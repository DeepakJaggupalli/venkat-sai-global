/**
 * Integration tests for the contract check after arrival against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_contract_checks
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_contract_checks npx vitest run --project integration src/modules/contract-checks
 *   node scripts/test-db.mjs vsg_test_contract_checks --drop
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Contract checks (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { pgErrorInfo } = await import("@/modules/organizations/errors");
  const { createUser, reloadUser, staffContext, tasksSince } = await import("@/modules/organizations/testing");
  const { generateVerificationCode } = await import("@/modules/training/certificates");
  const { maskPhone } = await import("@/lib/format");
  const service = await import("./service");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type CvSubmissionStatus = import("@/db/schema/cv-submissions").CvSubmissionStatus;

  const COMMENT = "Salary lower than contract (integration test)";
  let manager: StaffContext;
  let viewer: StaffContext;
  let orgId = "";
  // The business inbox setting is shared with the other suites in the test database: restored afterwards.
  const INBOX_KEY = "notifications.business_inbox_email";
  let savedInbox: (typeof s.platformSettings.$inferSelect)[] = [];

  beforeAll(async () => {
    savedInbox = await db.select().from(s.platformSettings).where(eq(s.platformSettings.key, INBOX_KEY));
    await db.insert(s.countries).values({ code: "AE", name: "United Arab Emirates" }).onConflictDoNothing();
    const [org] = await db
      .insert(s.organizations)
      .values({ type: "employer", name: "Contract test employer", slug: `contract-test-${randomUUID().slice(0, 8)}` })
      .returning({ id: s.organizations.id });
    orgId = org!.id;
    await setSetting(INBOX_KEY, "inbox@vsg-test.invalid", null);
    await setFeatureFlag("ops.worker_checkins", true, null);
    await setFeatureFlag("ops.contract_checks", true, null);
    manager = staffContext(await createUser({ isStaff: true, displayName: "Contract manager" }), ["candidates.view", "candidates.manage"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Contract viewer" }), ["candidates.view"]);
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(eq(s.platformSettings.key, INBOX_KEY));
    if (savedInbox.length) await db.insert(s.platformSettings).values(savedInbox);
    await pool.end();
  });

  const ip = () => `test-${randomUUID()}`;
  const phone = () => `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

  async function cv(opts: { status?: CvSubmissionStatus; phone?: string; organizationId?: string | null } = {}) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-T${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Ravi Kumar",
        phone: opts.phone ?? phone(),
        tradeLabel: "Pipe welder",
        preferredCountryCode: "AE",
        status: opts.status ?? "departed",
        statusChangedAt: new Date(Date.now() - 8 * 86_400_000),
        consentToContact: true,
        placedOrganizationId: opts.organizationId === undefined ? orgId : opts.organizationId,
      })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code, phone: s.cvSubmissions.phone });
    return row!;
  }

  async function checkin(cvSubmissionId: string, dayMark = 7) {
    const [row] = await db.insert(s.workerCheckins).values({ cvSubmissionId, dayMark, code: generateVerificationCode() }).returning({ id: s.workerCheckins.id, code: s.workerCheckins.code });
    return row!;
  }

  async function checkFor(cvSubmissionId: string) {
    const [row] = await db.select().from(s.workerContractChecks).where(eq(s.workerContractChecks.cvSubmissionId, cvSubmissionId)).limit(1);
    return row ?? null;
  }

  /** Staff alerts and business-inbox copies for one contract check row / CV code since `since`. */
  async function alerts(since: Date, rowId: string, cvCode: string) {
    const staff = (await tasksSince(since, "notifications.dispatch_staff")).filter((t) => t.payload.event === "checkin.contract_problem" && String(t.payload.dedupeKey).endsWith(rowId));
    const inbox = (await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "checkin.contract_problem" && (t.payload.data as Record<string, unknown>).code === cvCode);
    return { staff, inbox };
  }

  async function expectCode(promise: Promise<unknown>, code: string) {
    await expect(promise).rejects.toMatchObject({ code });
  }

  async function withAccount(accountPhone: string, verified: boolean) {
    const user = await createUser({ displayName: "Worker account" });
    await db.update(s.users).set({ phone: accountPhone, phoneVerifiedAt: verified ? new Date() : null }).where(eq(s.users.id, user.id));
    return reloadUser(user.id);
  }

  it("asks a departed CV with a check-in until it is answered", async () => {
    const departed = await cv();
    const c = await checkin(departed.id);
    expect(await service.contractQuestionDue(c.code)).toBe(true);
    expect(await service.contractQuestionDue("not-a-code")).toBe(false);

    const travelling = await cv({ status: "visa" });
    const c2 = await checkin(travelling.id);
    expect(await service.contractQuestionDue(c2.code)).toBe(false);

    await service.answerContractCheckByCheckin(c.code, { answer: "yes" }, { ipHash: ip() });
    expect(await service.contractQuestionDue(c.code)).toBe(false);
  });

  it("opens an item on a check-in 'no', audits without the comment and alerts staff once", async () => {
    const since = new Date(Date.now() - 1000);
    const worker = await cv();
    const c = await checkin(worker.id);
    expect(await service.answerContractCheckByCheckin(c.code, { answer: "no", comment: `  ${COMMENT}  ` }, { ipHash: ip() })).toEqual({ problem: true });

    const row = await checkFor(worker.id);
    expect(row).toMatchObject({ answer: "no", status: "open", source: "checkin", checkinId: c.id, organizationId: orgId, comment: COMMENT, answeredByUserId: null });

    const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, row!.id), eq(s.auditLogs.action, "contract_check.answered")));
    expect(audits).toHaveLength(1);
    expect(audits[0]!.actorType).toBe("anonymous");
    expect(audits[0]!.metadata).toEqual({ answer: "no", source: "checkin", escalated: false });

    const { staff, inbox } = await alerts(since, row!.id, worker.code);
    expect(staff).toHaveLength(1);
    expect(inbox).toHaveLength(1);
    expect(staff[0]!.payload).toMatchObject({ permission: "candidates.manage", link: "/admin/checkins/contracts", data: { code: worker.code, employer: "Contract test employer", answer: "No, it is different", via: "Check-in, day 7", forStaff: true } });
    for (const task of [...staff, ...inbox]) {
      expect(JSON.stringify(task.payload)).not.toContain("Salary lower");
      expect(JSON.stringify(task.payload)).not.toContain(worker.phone);
    }
  });

  it("writes an ok row for 'yes' and alerts nobody", async () => {
    const since = new Date(Date.now() - 1000);
    const worker = await cv();
    const c = await checkin(worker.id);
    expect(await service.answerContractCheckByCheckin(c.code, { answer: "yes" }, { ipHash: ip() })).toEqual({ problem: false });
    const row = await checkFor(worker.id);
    expect(row).toMatchObject({ answer: "yes", status: "ok", source: "checkin" });
    const { staff, inbox } = await alerts(since, row!.id, worker.code);
    expect(staff).toHaveLength(0);
    expect(inbox).toHaveLength(0);
  });

  it("ignores a repeat answer and escalates a 'yes' to open exactly once", async () => {
    const since = new Date(Date.now() - 1000);
    const worker = await cv();
    const day7 = await checkin(worker.id, 7);
    const day30 = await checkin(worker.id, 30);
    await service.answerContractCheckByCheckin(day7.code, { answer: "yes" }, { ipHash: ip() });
    await service.answerContractCheckByCheckin(day30.code, { answer: "yes" }, { ipHash: ip() });
    expect(await checkFor(worker.id)).toMatchObject({ status: "ok", checkinId: day7.id });

    expect(await service.answerContractCheckByCheckin(day30.code, { answer: "not_sure" }, { ipHash: ip() })).toEqual({ problem: true });
    const row = await checkFor(worker.id);
    expect(row).toMatchObject({ answer: "not_sure", status: "open", checkinId: day30.id });

    await service.answerContractCheckByCheckin(day7.code, { answer: "no" }, { ipHash: ip() });
    await service.answerContractCheckByCheckin(day7.code, { answer: "yes" }, { ipHash: ip() });
    expect(await checkFor(worker.id)).toMatchObject({ answer: "not_sure", status: "open", checkinId: day30.id });

    const { staff } = await alerts(since, row!.id, worker.code);
    expect(staff).toHaveLength(1);
    expect(staff[0]!.payload).toMatchObject({ data: { via: "Check-in, day 30", answer: "Not sure" } });
    const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, row!.id), eq(s.auditLogs.action, "contract_check.answered")));
    expect(audits.map((a) => (a.metadata as { escalated: boolean }).escalated).sort()).toEqual([false, true]);
  });

  it("refuses an unknown code and writes nothing", async () => {
    const before = await db.select({ id: s.workerContractChecks.id }).from(s.workerContractChecks);
    await expectCode(service.answerContractCheckByCheckin("ZZZZZZZZZZZZ", { answer: "no" }, { ipHash: ip() }), "not_found");
    await expectCode(service.answerContractCheckByCheckin("bad", { answer: "no" }, { ipHash: ip() }), "not_found");
    expect(await db.select({ id: s.workerContractChecks.id }).from(s.workerContractChecks)).toHaveLength(before.length);
  });

  it("is not asked and writes nothing while switched off", async () => {
    const accountPhone = phone();
    const worker = await cv({ phone: accountPhone });
    const c = await checkin(worker.id);
    const user = await withAccount(accountPhone, true);
    await setFeatureFlag("ops.contract_checks", false, null);
    try {
      expect(await service.contractQuestionDue(c.code)).toBe(false);
      expect(await service.answerContractCheckByCheckin(c.code, { answer: "no" }, { ipHash: ip() })).toEqual({ problem: false });
      expect(await checkFor(worker.id)).toBeNull();
      expect(await service.contractCheckStateForUser(user)).toEqual({ due: null, open: null });
    } finally {
      await setFeatureFlag("ops.contract_checks", true, null);
    }
    expect(await service.contractQuestionDue(c.code)).toBe(true);
  });

  it("asks People Portal accounts only through a verified phone, for their own CVs", async () => {
    const since = new Date(Date.now() - 1000);
    const accountPhone = phone();
    const mine = await cv({ phone: accountPhone });
    await checkin(mine.id);
    const notYet = await cv({ phone: accountPhone });
    const someoneElse = await cv();
    await checkin(someoneElse.id);

    const unverified = await withAccount(phone(), false);
    expect(await service.contractCheckStateForUser({ phone: accountPhone, phoneVerifiedAt: null })).toEqual({ due: null, open: null });
    await expectCode(service.answerContractCheckAsWorker(unverified, mine.id, { answer: "no" }), "not_found");

    const user = await withAccount(accountPhone, true);
    const state = await service.contractCheckStateForUser(user);
    expect(state.due).toEqual({ cvSubmissionId: mine.id, code: mine.code, trade: "Pipe welder" });
    expect(state.open).toBeNull();

    await expectCode(service.answerContractCheckAsWorker(user, someoneElse.id, { answer: "no" }), "not_found");
    await expectCode(service.answerContractCheckAsWorker(user, notYet.id, { answer: "no" }), "invalid_state");
    expect(await checkFor(someoneElse.id)).toBeNull();

    expect(await service.answerContractCheckAsWorker(user, mine.id, { answer: "no", comment: COMMENT })).toEqual({ problem: true });
    const row = await checkFor(mine.id);
    expect(row).toMatchObject({ source: "portal", answeredByUserId: user.id, checkinId: null, status: "open", organizationId: orgId });
    expect(await service.contractCheckStateForUser(user)).toEqual({ due: null, open: { code: mine.code, trade: "Pipe welder" } });
    const { staff } = await alerts(since, row!.id, mine.code);
    expect(staff).toHaveLength(1);
    expect(staff[0]!.payload).toMatchObject({ data: { via: "People Portal" } });
  });

  it("lets staff record an answer from a call without an alert", async () => {
    const since = new Date(Date.now() - 1000);
    const fresh = await cv({ organizationId: null });
    await service.recordContractAnswer(manager, fresh.id, { answer: "not_sure", comment: "Said on the phone" });
    const opened = await checkFor(fresh.id);
    expect(opened).toMatchObject({ status: "open", source: "staff", answeredByUserId: manager.user.id, organizationId: null });
    await expectCode(service.recordContractAnswer(manager, fresh.id, { answer: "no" }), "already_answered");

    const fine = await cv();
    const c = await checkin(fine.id);
    await service.answerContractCheckByCheckin(c.code, { answer: "yes" }, { ipHash: ip() });
    await expectCode(service.recordContractAnswer(manager, fine.id, { answer: "yes" }), "already_answered");
    await service.recordContractAnswer(manager, fine.id, { answer: "no" });
    const escalated = await checkFor(fine.id);
    expect(escalated).toMatchObject({ status: "open", answer: "no", source: "staff", checkinId: null });

    expect((await alerts(since, opened!.id, fresh.code)).staff).toHaveLength(0);
    expect((await alerts(since, escalated!.id, fine.code)).staff).toHaveLength(0);

    const travelling = await cv({ status: "medical" });
    await expectCode(service.recordContractAnswer(manager, travelling.id, { answer: "no" }), "invalid_state");
    await expectCode(service.recordContractAnswer(manager, randomUUID(), { answer: "no" }), "not_found");
  });

  it("needs candidates.manage for every staff function", async () => {
    const worker = await cv();
    await expectCode(service.listContractProblems(viewer, "open"), "forbidden");
    await expectCode(service.countOpenContractChecks(viewer), "forbidden");
    await expectCode(service.contractSummariesForCvs(viewer, [worker.id]), "forbidden");
    await expectCode(service.contractCheckForCv(viewer, worker.id), "forbidden");
    await expectCode(service.recordContractAnswer(viewer, worker.id, { answer: "no" }), "forbidden");
    await expectCode(service.resolveContractCheck(viewer, randomUUID(), { outcome: "fixed", note: "x" }), "forbidden");
  });

  it("resolves an open item once and lists it under Resolved", async () => {
    const worker = await cv();
    const c = await checkin(worker.id);
    await service.answerContractCheckByCheckin(c.code, { answer: "no", comment: COMMENT }, { ipHash: ip() });
    const row = await checkFor(worker.id);
    const openBefore = await service.countOpenContractChecks(manager);
    expect((await service.listContractProblems(manager, "open")).map((i) => i.id)).toContain(row!.id);
    expect((await service.contractSummariesForCvs(manager, [worker.id, worker.id])).get(worker.id)).toEqual({ answer: "no", status: "open" });

    expect(await service.resolveContractCheck(manager, row!.id, { outcome: "fixed", note: "Employer corrected the salary" })).toEqual({ cvSubmissionId: worker.id });
    expect(await checkFor(worker.id)).toMatchObject({ status: "resolved", outcome: "fixed", staffNote: "Employer corrected the salary", resolvedByUserId: manager.user.id });
    expect(await service.countOpenContractChecks(manager)).toBe(openBefore - 1);
    const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, row!.id), eq(s.auditLogs.action, "contract_check.resolved")));
    expect(audits.map((a) => a.metadata)).toEqual([{ outcome: "fixed" }]);
    await expectCode(service.resolveContractCheck(manager, row!.id, { outcome: "not_fixed", note: "Again" }), "invalid_state");

    const resolved = (await service.listContractProblems(manager, "resolved")).find((i) => i.id === row!.id);
    expect(resolved).toMatchObject({ cvCode: worker.code, employer: "Contract test employer", country: "United Arab Emirates", dayMark: 7, comment: COMMENT, resolvedByName: "Contract manager" });
    expect((await service.listContractProblems(manager, "open")).map((i) => i.id)).not.toContain(row!.id);

    const card = await service.contractCheckForCv(manager, worker.id);
    expect(card).toMatchObject({ cv: { status: "departed", organizationId: orgId, organizationName: "Contract test employer" }, hasCheckin: true, check: { id: row!.id, status: "resolved" } });
    const blank = await cv();
    expect(await service.contractCheckForCv(manager, blank.id)).toMatchObject({ hasCheckin: false, check: null });
    expect(await service.contractCheckForCv(manager, randomUUID())).toBeNull();
  });

  it("shows full phone numbers only with candidates.view_contact, and logs that view", async () => {
    const worker = await cv();
    const c = await checkin(worker.id);
    await service.answerContractCheckByCheckin(c.code, { answer: "no" }, { ipHash: ip() });
    const caller = staffContext(await createUser({ isStaff: true, displayName: "Contract caller" }), ["candidates.view", "candidates.manage", "candidates.view_contact"]);
    const accessLogs = (userId: string) => db.select().from(s.dataAccessLogs).where(eq(s.dataAccessLogs.actorUserId, userId));

    const masked = (await service.listContractProblems(manager, "open")).find((i) => i.cvSubmissionId === worker.id);
    expect(masked).toMatchObject({ phone: null, phoneMasked: maskPhone(worker.phone) });
    expect(await accessLogs(manager.user.id)).toHaveLength(0);

    const full = (await service.listContractProblems(caller, "open")).find((i) => i.cvSubmissionId === worker.id);
    expect(full).toMatchObject({ phone: worker.phone });
    const logs = await accessLogs(caller.user.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ subjectType: "cv_submission", subjectId: "list", dataCategory: "contact", accessType: "view" });
    expect(logs[0]!.metadata).toMatchObject({ codes: expect.arrayContaining([worker.code]) });

    // The CV page card never carries the number (the CV page shows and logs it itself).
    expect((await service.contractCheckForCv(caller, worker.id))?.check).toMatchObject({ phone: null });
  });

  it("keeps answer, status and resolution consistent in the database", async () => {
    const worker = await cv();
    const base = { cvSubmissionId: worker.id, source: "staff" as const };
    const statusClash = await db
      .insert(s.workerContractChecks)
      .values({ ...base, answer: "no", status: "ok" })
      .catch((error: unknown) => error);
    expect(pgErrorInfo(statusClash)).toMatchObject({ code: "23514", constraint: "worker_contract_checks_status_chk" });
    const noOutcome = await db
      .insert(s.workerContractChecks)
      .values({ ...base, answer: "no", status: "resolved", resolvedAt: new Date() })
      .catch((error: unknown) => error);
    expect(pgErrorInfo(noOutcome)).toMatchObject({ code: "23514", constraint: "worker_contract_checks_resolved_chk" });
  });
});
