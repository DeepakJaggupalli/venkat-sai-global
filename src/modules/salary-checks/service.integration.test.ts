/**
 * Integration tests for the monthly salary check against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_salary_checks
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_salary_checks npx vitest run --project integration src/modules/salary-checks
 *   node scripts/test-db.mjs vsg_test_salary_checks --drop
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Salary checks (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq, inArray } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createUser, reloadUser, staffContext, tasksSince } = await import("@/modules/organizations/testing");
  const { generateVerificationCode } = await import("@/modules/training/certificates");
  const { addMonths, monthStart, toMonthParam } = await import("./rules");
  const queries = await import("./queries");
  const service = await import("./service");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type CvSubmissionStatus = import("@/db/schema/cv-submissions").CvSubmissionStatus;
  type SalaryCheckRow = typeof s.workerSalaryChecks.$inferInsert;

  const COMMENT = "Two weeks late again (integration test)";
  const SETTING_KEYS = ["salary_checks.day_of_month", "salary_checks.max_months", "notifications.business_inbox_email"];
  const FLAG_KEYS = ["ops.salary_checks", "ops.worker_checkins", "ops.help_requests"];
  // Settings and switches are shared with the other suites in the test database: saved here, restored afterwards.
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];

  // The daily task runs "on the 15th of this month" (the day set below), so it asks about last month.
  const today = queries.officeDay();
  const now = new Date(`${today.slice(0, 7)}-15T06:00:00.000Z`);
  const month = addMonths(monthStart(today), -1);
  /** The 10th of the month `n` months before this one (a departure day). */
  const departed = (n: number) => new Date(`${addMonths(monthStart(today), -n).slice(0, 7)}-10T06:00:00.000Z`);

  let manager: StaffContext;
  let managerNoContact: StaffContext;
  let viewer: StaffContext;
  let orgId = "";

  beforeAll(async () => {
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    savedFlags = await db.select().from(s.featureFlags).where(inArray(s.featureFlags.key, FLAG_KEYS));
    await db.insert(s.countries).values({ code: "AE", name: "United Arab Emirates" }).onConflictDoNothing();
    const [org] = await db
      .insert(s.organizations)
      .values({ type: "employer", name: "Salary test employer", slug: `salary-test-${randomUUID().slice(0, 8)}` })
      .returning({ id: s.organizations.id });
    orgId = org!.id;
    await setSetting("salary_checks.day_of_month", 15, null);
    await setSetting("salary_checks.max_months", 6, null);
    await setSetting("notifications.business_inbox_email", "inbox@vsg-test.invalid", null);
    await setFeatureFlag("ops.worker_checkins", true, null);
    await setFeatureFlag("ops.salary_checks", true, null);
    await setFeatureFlag("ops.help_requests", false, null);
    manager = staffContext(await createUser({ isStaff: true, displayName: "Salary manager" }), ["candidates.view", "candidates.manage", "candidates.view_contact"]);
    managerNoContact = staffContext(await createUser({ isStaff: true, displayName: "Salary manager (no contact)" }), ["candidates.view", "candidates.manage"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Salary viewer" }), ["candidates.view"]);
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await db.delete(s.featureFlags).where(inArray(s.featureFlags.key, FLAG_KEYS));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await pool.end();
  });

  const ip = () => `test-${randomUUID()}`;
  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

  async function cv(opts: { status?: CvSubmissionStatus; phone?: string; departedMonthsAgo?: number; checkin?: boolean } = {}) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-S${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Ravi Kumar",
        phone: opts.phone ?? phone(),
        tradeLabel: "Pipe welder",
        preferredCountryCode: "AE",
        status: opts.status ?? "departed",
        statusChangedAt: departed(opts.departedMonthsAgo ?? 3),
        consentToContact: true,
        placedOrganizationId: orgId,
      })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code, phone: s.cvSubmissions.phone });
    const code = opts.checkin === false ? null : await checkin(row!.id);
    return { ...row!, checkinCode: code };
  }

  async function checkin(cvSubmissionId: string, dayMark = 7) {
    const [row] = await db.insert(s.workerCheckins).values({ cvSubmissionId, dayMark, code: generateVerificationCode() }).returning({ code: s.workerCheckins.code });
    return row!.code;
  }

  async function salaryRow(values: SalaryCheckRow) {
    const [row] = await db.insert(s.workerSalaryChecks).values(values).returning();
    return row!;
  }

  async function rowsFor(cvSubmissionId: string) {
    return db.select().from(s.workerSalaryChecks).where(eq(s.workerSalaryChecks.cvSubmissionId, cvSubmissionId)).orderBy(s.workerSalaryChecks.salaryMonth);
  }

  async function rowById(id: string) {
    const [row] = await db.select().from(s.workerSalaryChecks).where(eq(s.workerSalaryChecks.id, id)).limit(1);
    return row ?? null;
  }

  async function withAccount(accountPhone: string, verified: boolean) {
    const user = await createUser({ displayName: "Worker account" });
    await db.update(s.users).set({ phone: accountPhone, phoneVerifiedAt: verified ? new Date() : null }).where(eq(s.users.id, user.id));
    return reloadUser(user.id);
  }

  async function staffAlerts(since: Date, rowId: string) {
    return (await tasksSince(since, "notifications.dispatch_staff")).filter((t) => t.payload.event === "salary.problem" && t.payload.dedupeKey === `salary.problem:${rowId}`);
  }

  async function expectCode(promise: Promise<unknown>, code: string) {
    await expect(promise).rejects.toMatchObject({ code });
  }

  it("asks each worker abroad about last month once, from the first full month, and nudges verified accounts", async () => {
    const since = new Date();
    const asked = await cv();
    const askedAccount = await withAccount(asked.phone, true);
    const unverified = await cv();
    await withAccount(unverified.phone, false);
    const tooSoon = await cv({ departedMonthsAgo: 1 });
    const tooLong = await cv({ departedMonthsAgo: 9 });
    const noCheckin = await cv({ checkin: false });
    const travelling = await cv({ status: "visa" });
    const samePhone = phone();
    const earlier = await cv({ phone: samePhone, departedMonthsAgo: 5 });
    const later = await cv({ phone: samePhone, departedMonthsAgo: 3 });
    const back = await cv();
    await db.insert(s.workerReturns).values({ cvSubmissionId: back.id, status: "available", source: "staff", availableFrom: today, availableSince: new Date() });
    const ended = await cv();
    await db.insert(s.workerReturns).values({ cvSubmissionId: ended.id, status: "abroad", source: "staff", contractEndsOn: addMonths(month, -1) });
    const stillAbroad = await cv();
    await db.insert(s.workerReturns).values({ cvSubmissionId: stillAbroad.id, status: "abroad", source: "staff", contractEndsOn: addMonths(month, 6) });

    const first = await service.runSalaryChecksDaily(now);
    expect(first.created).toBeGreaterThanOrEqual(4);

    for (const c of [asked, unverified, later, stillAbroad]) {
      const rows = await rowsFor(c.id);
      expect(rows.map((r) => [r.salaryMonth, r.status, r.organizationId])).toEqual([[month, "waiting", orgId]]);
    }
    for (const c of [tooSoon, tooLong, noCheckin, travelling, earlier, back, ended]) expect(await rowsFor(c.id)).toEqual([]);

    const [askedRow] = await rowsFor(asked.id);
    const [unverifiedRow] = await rowsFor(unverified.id);
    const nudges = (await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "salary.check_due");
    const askedNudge = nudges.filter((t) => t.payload.dedupeKey === `salary.check_due:${askedRow!.id}`);
    expect(askedNudge).toHaveLength(1);
    expect(askedNudge[0]!.payload).toMatchObject({ recipients: [{ userId: askedAccount.id }], link: "/talent#salary-check" });
    // Data minimisation: the month only (no trade, employer or phone).
    expect(Object.keys(askedNudge[0]!.payload.data as Record<string, unknown>)).toEqual(["month"]);
    expect(nudges.filter((t) => t.payload.dedupeKey === `salary.check_due:${unverifiedRow!.id}`)).toHaveLength(0);

    // Running again the same day (or catching up later) asks nobody twice and sends one staff digest a month.
    const second = await service.runSalaryChecksDaily(now);
    expect(second.created).toBe(0);
    expect(await rowsFor(asked.id)).toHaveLength(1);
    const digests = (await tasksSince(new Date(0), "notifications.dispatch_staff")).filter((t) => t.payload.dedupeKey === `salary.checks_ready:${toMonthParam(month)}`);
    expect(digests).toHaveLength(1);
    expect(digests[0]!.payload).toMatchObject({ event: "salary.checks_ready", permission: "candidates.manage", link: "/admin/checkins/salary?show=send" });
    expect(Number((digests[0]!.payload.data as Record<string, unknown>).count)).toBeGreaterThanOrEqual(4);

    // The worker's pages see the waiting month.
    expect(await queries.salaryLinkDue(asked.checkinCode!)).toEqual({ month });
    expect(await queries.getPublicSalaryCheck(asked.checkinCode!)).toMatchObject({ firstName: "Ravi", due: { month }, open: null, answered: null });
    const state = await queries.salaryCheckStateForUser(askedAccount);
    expect(state.due).toEqual({ cvSubmissionId: asked.id, cvCode: asked.code, trade: "Pipe welder", month });
    expect(state.open).toBeNull();
  });

  it("does not ask before the day of the month, nor while switched off", async () => {
    const waiting = await cv();
    const early = await service.runSalaryChecksDaily(new Date(`${today.slice(0, 7)}-14T06:00:00.000Z`));
    expect(early.created).toBe(0);
    await setFeatureFlag("ops.salary_checks", false, null);
    try {
      expect((await service.runSalaryChecksDaily(now)).created).toBe(0);
      expect(await rowsFor(waiting.id)).toEqual([]);
      expect(await queries.salaryChecksOn()).toBe(false);
    } finally {
      await setFeatureFlag("ops.salary_checks", true, null);
    }
  });

  it("takes the worker's answer by link once, alerts staff for a problem and never shares the comment", async () => {
    const worker = await cv();
    await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: addMonths(month, -1), status: "open", answer: "not_paid", source: "checkin", answeredAt: new Date() });
    const row = await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: month });
    const since = new Date();

    await expectCode(service.answerSalaryCheckByLink("not-a-code", { month, answer: "late" }, { ipHash: ip() }), "not_found");
    await expectCode(service.answerSalaryCheckByLink("ZZZZZZZZZZZZ", { month, answer: "late" }, { ipHash: ip() }), "not_found");
    // A month that was never asked looks like a broken link.
    await expectCode(service.answerSalaryCheckByLink(worker.checkinCode!, { month: addMonths(month, -3), answer: "late" }, { ipHash: ip() }), "not_found");

    expect(await service.answerSalaryCheckByLink(worker.checkinCode!, { month, answer: "late", comment: COMMENT, lang: "hi" }, { ipHash: ip() })).toEqual({ result: "problem" });
    const saved = await rowById(row.id);
    expect(saved).toMatchObject({ status: "open", answer: "late", comment: COMMENT, source: "checkin", locale: "hi", answeredByUserId: null });
    expect(saved!.answeredAt).not.toBeNull();

    const alerts = await staffAlerts(since, row.id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.payload).toMatchObject({ permission: "candidates.manage", link: "/admin/checkins/salary?show=problems", channels: ["in_app"] });
    expect(alerts[0]!.payload.data).toMatchObject({ code: worker.code, name: "Ravi Kumar", employer: "Salary test employer", answer: "Yes, but it came late", via: "Check-in link", streak: 2 });
    const inbox = (await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "salary.problem" && (t.payload.data as Record<string, unknown>).code === worker.code);
    expect(inbox).toHaveLength(1);
    for (const task of [...alerts, ...inbox]) {
      expect(JSON.stringify(task.payload)).not.toContain(COMMENT);
      expect(JSON.stringify(task.payload)).not.toContain(worker.phone);
    }
    const [audit] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, "salary_check.answered"), eq(s.auditLogs.entityId, row.id)));
    expect(audit).toMatchObject({ actorType: "anonymous", metadata: { answer: "late", source: "checkin", escalated: false } });
    expect(JSON.stringify(audit!.metadata)).not.toContain(COMMENT);

    // The first answer wins: a second answer is reported back, and staff are not alerted twice.
    expect(await service.answerSalaryCheckByLink(worker.checkinCode!, { month, answer: "on_time" }, { ipHash: ip() })).toEqual({ result: "already" });
    expect(await rowById(row.id)).toMatchObject({ status: "open", answer: "late" });
    expect(await staffAlerts(since, row.id)).toHaveLength(1);
    expect(await queries.getPublicSalaryCheck(worker.checkinCode!)).toMatchObject({ due: null, open: { month }, answered: { month, answer: "late" } });

    await setFeatureFlag("ops.salary_checks", false, null);
    try {
      await expectCode(service.answerSalaryCheckByLink(worker.checkinCode!, { month, answer: "late" }, { ipHash: ip() }), "feature_off");
    } finally {
      await setFeatureFlag("ops.salary_checks", true, null);
    }
  });

  it("limits answers per link", async () => {
    const worker = await cv();
    for (let i = 0; i < 10; i++) await expectCode(service.answerSalaryCheckByLink(worker.checkinCode!, { month: addMonths(month, -4), answer: "late" }, { ipHash: ip() }), "not_found");
    await expectCode(service.answerSalaryCheckByLink(worker.checkinCode!, { month: addMonths(month, -4), answer: "late" }, { ipHash: ip() }), "rate_limited");
  });

  it("takes an on-time answer in the People Portal only for the account's verified phone", async () => {
    const worker = await cv();
    const row = await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: month });
    const unverified = await withAccount(phone(), false);
    const stranger = await withAccount(phone(), true);
    const input = { cvSubmissionId: worker.id, month, answer: "on_time" as const };

    await expectCode(service.answerSalaryCheckAsWorker(unverified, input, "en"), "not_found");
    await expectCode(service.answerSalaryCheckAsWorker(stranger, input, "en"), "not_found");
    expect((await queries.salaryCheckStateForUser(stranger)).due).toBeNull();

    const owner = await withAccount(worker.phone, true);
    const since = new Date();
    expect(await service.answerSalaryCheckAsWorker(owner, input, "te")).toEqual({ result: "ok" });
    expect(await rowById(row.id)).toMatchObject({ status: "ok", answer: "on_time", source: "portal", locale: "te", answeredByUserId: owner.id, comment: null });
    expect(await staffAlerts(since, row.id)).toHaveLength(0);
    expect(await queries.salaryCheckStateForUser(owner)).toEqual({ due: null, open: null });
    expect(await service.answerSalaryCheckAsWorker(owner, input, "te")).toEqual({ result: "already" });
  });

  it("lets staff record an answer, escalate an on-time month and resolve a problem once", async () => {
    const worker = await cv();
    const row = await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: month });
    const since = new Date();

    await expectCode(service.recordSalaryAnswer(viewer, { id: row.id, answer: "on_time" }), "forbidden");
    await service.recordSalaryAnswer(manager, { id: row.id, answer: "on_time" });
    expect(await rowById(row.id)).toMatchObject({ status: "ok", answer: "on_time", source: "staff", answeredByUserId: manager.user.id });

    // A later call found a problem: the on-time month becomes an open item (no alert: staff already know).
    await service.recordSalaryAnswer(manager, { id: row.id, answer: "not_paid", comment: "Told us on a call" });
    expect(await rowById(row.id)).toMatchObject({ status: "open", answer: "not_paid", comment: "Told us on a call" });
    expect(await staffAlerts(since, row.id)).toHaveLength(0);
    const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, "salary_check.answered"), eq(s.auditLogs.entityId, row.id))).orderBy(s.auditLogs.id);
    expect(audits.map((a) => a.metadata)).toEqual([
      { answer: "on_time", source: "staff", escalated: false },
      { answer: "not_paid", source: "staff", escalated: true },
    ]);
    await expectCode(service.recordSalaryAnswer(manager, { id: row.id, answer: "late" }), "already_answered");
    await expectCode(service.recordSalaryAnswer(manager, { id: randomUUID(), answer: "late" }), "not_found");

    await expectCode(service.resolveSalaryCheck(viewer, { id: row.id, outcome: "paid", note: "Paid" }), "forbidden");
    await service.resolveSalaryCheck(manager, { id: row.id, outcome: "worker_declined", note: "The worker asked us to wait a month" });
    expect(await rowById(row.id)).toMatchObject({ status: "resolved", outcome: "worker_declined", staffNote: "The worker asked us to wait a month", resolvedByUserId: manager.user.id });
    await expectCode(service.resolveSalaryCheck(manager, { id: row.id, outcome: "paid", note: "Again" }), "invalid_state");

    // A month nobody answered can be recorded by staff; a waiting month cannot be resolved.
    const silent = await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: addMonths(month, -1), status: "no_answer" });
    await expectCode(service.resolveSalaryCheck(manager, { id: silent.id, outcome: "paid", note: "x" }), "invalid_state");
    await service.recordSalaryAnswer(manager, { id: silent.id, answer: "paid_less" });
    expect(await rowById(silent.id)).toMatchObject({ status: "open", answer: "paid_less", source: "staff" });
  });

  it("opens WhatsApp only for staff who may see the phone, marks the month sent and logs the reveal", async () => {
    const worker = await cv();
    const older = await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: addMonths(month, -1), status: "ok", answer: "on_time", source: "checkin", answeredAt: new Date(), locale: "te" });
    const row = await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: month });

    expect((await queries.listSalaryChecksToSend(manager)).map((i) => i.id)).toContain(row.id);
    await expectCode(service.salaryCheckWhatsappHref(managerNoContact, row.id), "forbidden");
    await expectCode(service.salaryCheckWhatsappHref(viewer, row.id), "forbidden");
    await expectCode(service.salaryCheckWhatsappHref(manager, older.id), "invalid_state");
    await expectCode(service.salaryCheckWhatsappHref(manager, randomUUID()), "not_found");

    const latestCode = await checkin(worker.id, 30);
    const href = await service.salaryCheckWhatsappHref(manager, row.id);
    expect(href).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
    const text = decodeURIComponent(href.split("?text=")[1]!);
    expect(text).toContain("Hello Ravi, this is Venkat Sai.");
    expect(text).toContain(`/checkin/${latestCode}/salary?lang=te`);
    expect(text).not.toContain("Salary test employer");
    expect((await rowById(row.id))!.sentAt).not.toBeNull();
    const [log] = await db.select().from(s.dataAccessLogs).where(and(eq(s.dataAccessLogs.subjectId, worker.id), eq(s.dataAccessLogs.reason, "Salary check: WhatsApp")));
    expect(log).toMatchObject({ actorUserId: manager.user.id, accessType: "share", dataCategory: "contact", metadata: { code: worker.code, month: toMonthParam(month) } });

    expect((await queries.listSalaryChecksToSend(manager)).map((i) => i.id)).not.toContain(row.id);
    const sent = (await queries.listSentSalaryChecks(manager)).find((i) => i.id === row.id);
    expect(sent).toMatchObject({ phone: null, cvCode: worker.code });
    expect(sent!.phoneMasked).not.toBe(worker.phone);
  });

  it("lists problems with phones only for contact staff, counts them, and sums answers by employer", async () => {
    const worker = await cv();
    const row = await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: month, status: "open", answer: "paid_less", source: "portal", answeredAt: new Date() });
    await salaryRow({ cvSubmissionId: worker.id, organizationId: orgId, salaryMonth: addMonths(month, -1), status: "no_answer" });

    await expectCode(queries.listSalaryProblems(viewer, "open"), "forbidden");
    await expectCode(queries.countSalaryChecks(viewer), "forbidden");
    const withPhone = (await queries.listSalaryProblems(manager, "open", { organizationId: orgId })).find((i) => i.id === row.id);
    expect(withPhone).toMatchObject({ phone: worker.phone, employer: "Salary test employer", country: "United Arab Emirates", answer: "paid_less" });
    const [log] = await db
      .select()
      .from(s.dataAccessLogs)
      .where(and(eq(s.dataAccessLogs.actorUserId, manager.user.id), eq(s.dataAccessLogs.reason, "Salary checks queue (phone numbers shown to contact workers)")));
    expect(log).toMatchObject({ accessType: "view", dataCategory: "contact" });
    const masked = (await queries.listSalaryProblems(managerNoContact, "open")).find((i) => i.id === row.id);
    expect(masked).toMatchObject({ phone: null });
    expect(await queries.listSalaryProblems(manager, "open", { organizationId: randomUUID() })).toEqual([]);

    const counts = await queries.countSalaryChecks(manager);
    expect(counts.open).toBeGreaterThanOrEqual(1);

    const employer = (await queries.salaryByEmployer(manager, { months: 12 })).find((r) => r.organizationId === orgId);
    expect(employer).toMatchObject({ name: "Salary test employer" });
    expect(employer!.paidLess).toBeGreaterThanOrEqual(1);
    expect(employer!.noAnswer).toBeGreaterThanOrEqual(1);
    expect(employer!.asked).toBeGreaterThanOrEqual(employer!.answers + employer!.noAnswer);

    const history = await queries.salaryHistoryForCv(manager, worker.id);
    expect(history!.rows.map((r) => r.month)).toEqual([month, addMonths(month, -1)]);
    expect(history!.rows.every((r) => r.phone === null)).toBe(true);
    expect(history).toMatchObject({ stopReason: null, day: 15, cv: { status: "departed", organizationId: orgId } });
    const recent = await queries.recentMonthsForCvs(manager, [worker.id], 6);
    expect(recent.get(worker.id)!.map((r) => r.status)).toEqual(["open", "no_answer"]);
    expect(await queries.openHelpRequestsForCvs(manager, [worker.id])).toEqual(new Map());
  });

  it("counts an employer's problem months without those closed as no real problem", async () => {
    const [cleared] = await db
      .insert(s.organizations)
      .values({ type: "employer", name: "Salary cleared employer", slug: `salary-cleared-${randomUUID().slice(0, 8)}` })
      .returning({ id: s.organizations.id });
    const worker = await cv();
    const resolved = { cvSubmissionId: worker.id, organizationId: cleared!.id, status: "resolved", source: "staff", answeredAt: new Date(), resolvedAt: new Date() } as const;
    await salaryRow({ ...resolved, salaryMonth: month, answer: "late", outcome: "no_problem" });
    await salaryRow({ ...resolved, salaryMonth: addMonths(month, -1), answer: "not_paid", outcome: "no_problem" });
    const byCleared = async () => (await queries.salaryByEmployer(manager, { months: 12 })).find((r) => r.organizationId === cleared!.id);
    expect(await byCleared()).toMatchObject({ late: 1, notPaid: 1, lateProblems: 0, unpaidProblems: 0 });

    // "The worker asked us not to act" still counts as a problem (the employer scorecard rule).
    await salaryRow({ ...resolved, salaryMonth: addMonths(month, -2), answer: "paid_less", outcome: "worker_declined" });
    expect(await byCleared()).toMatchObject({ paidLess: 1, lateProblems: 0, unpaidProblems: 1 });
  });

  it("explains on the CV page why a placement is not asked", async () => {
    const back = await cv();
    await db.insert(s.workerReturns).values({ cvSubmissionId: back.id, status: "available", source: "staff", availableFrom: today, availableSince: new Date() });
    expect((await queries.salaryHistoryForCv(manager, back.id))!.stopReason).toBe("back");
    expect((await queries.salaryHistoryForCv(manager, (await cv({ checkin: false })).id))!.stopReason).toBe("no_checkin");
    expect((await queries.salaryHistoryForCv(manager, (await cv({ departedMonthsAgo: 1 })).id))!.stopReason).toBe("not_yet");
    expect((await queries.salaryHistoryForCv(manager, (await cv({ status: "medical" })).id))!.stopReason).toBe("not_departed");
    expect(await queries.salaryHistoryForCv(manager, randomUUID())).toBeNull();
  });

  it("closes months unanswered after 35 days, keeps one waiting month per placement and deletes old rows except open ones", async () => {
    const stale = await cv({ checkin: false });
    const staleRow = await salaryRow({ cvSubmissionId: stale.id, organizationId: orgId, salaryMonth: addMonths(month, -2), createdAt: new Date(now.getTime() - 40 * 86_400_000) });
    const fresh = await salaryRow({ cvSubmissionId: stale.id, organizationId: orgId, salaryMonth: addMonths(month, -1) });
    const oldOk = await salaryRow({ cvSubmissionId: stale.id, organizationId: orgId, salaryMonth: addMonths(month, -30), status: "ok", answer: "on_time", source: "staff", answeredAt: new Date() });
    const oldOpen = await salaryRow({ cvSubmissionId: stale.id, organizationId: orgId, salaryMonth: addMonths(month, -30 - 1), status: "open", answer: "late", source: "staff", answeredAt: new Date() });

    const moving = await cv();
    const lastMonth = await salaryRow({ cvSubmissionId: moving.id, organizationId: orgId, salaryMonth: addMonths(month, -1) });

    const summary = await service.runSalaryChecksDaily(now);
    expect(summary.closed).toBeGreaterThanOrEqual(1);
    expect(summary.deleted).toBeGreaterThanOrEqual(1);
    expect((await rowById(staleRow.id))!.status).toBe("no_answer");
    expect((await rowById(fresh.id))!.status).toBe("waiting");
    expect(await rowById(oldOk.id)).toBeNull();
    expect((await rowById(oldOpen.id))!.status).toBe("open");

    // Asking this month closes last month's waiting row of the same placement.
    expect((await rowById(lastMonth.id))!.status).toBe("no_answer");
    expect((await rowsFor(moving.id)).find((r) => r.salaryMonth === month)).toMatchObject({ status: "waiting" });
  });
});
