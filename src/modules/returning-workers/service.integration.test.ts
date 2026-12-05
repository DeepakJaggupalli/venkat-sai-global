/**
 * Integration tests for returning workers against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_returning
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_returning npx vitest run --project integration src/modules/returning-workers
 *   node scripts/test-db.mjs vsg_test_returning --drop
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Returning workers (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq, inArray } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createCandidate, createUser, reloadUser, staffContext, tasksSince } = await import("@/modules/organizations/testing");
  const { addDays } = await import("@/modules/training/rules");
  const service = await import("./service");
  const queries = await import("./queries");
  const { workerReturnSchema, staffReturnSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type SessionUser = import("@/modules/identity/session").SessionUser;
  type CvSubmissionStatus = import("@/db/schema/cv-submissions").CvSubmissionStatus;

  const DAY = 86_400_000;
  const INBOX_KEY = "notifications.business_inbox_email";
  const REMIND_KEY = "returning_workers.remind_days_before";
  const FEATURE_KEY = "ops.returning_workers";
  // Shared rows this file changes; put back afterwards so other test files see the database as they left it.
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];
  let manager: StaffContext;
  let caller: StaffContext;
  let viewer: StaffContext;
  let today = "";

  beforeAll(async () => {
    await db
      .insert(s.countries)
      .values([
        { code: "AE", name: "United Arab Emirates" },
        { code: "SA", name: "Saudi Arabia" },
      ])
      .onConflictDoNothing();
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, [INBOX_KEY, REMIND_KEY]));
    savedFlags = await db.select().from(s.featureFlags).where(eq(s.featureFlags.key, FEATURE_KEY));
    await setSetting(INBOX_KEY, "inbox@vsg-test.invalid", null);
    await setSetting(REMIND_KEY, 45, null);
    await setFeatureFlag(FEATURE_KEY, true, null);
    manager = staffContext(await createUser({ isStaff: true, displayName: "Returns manager" }), ["candidates.view", "candidates.manage"]);
    caller = staffContext(await createUser({ isStaff: true, displayName: "Returns caller" }), ["candidates.view", "candidates.manage", "candidates.view_contact"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Returns viewer" }), ["candidates.view"]);
    today = queries.officeToday();
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, [INBOX_KEY, REMIND_KEY]));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await db.delete(s.featureFlags).where(eq(s.featureFlags.key, FEATURE_KEY));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await pool.end();
  });

  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

  async function cv(opts: { phone: string; status?: CvSubmissionStatus; daysAgo?: number; createdDaysAgo?: number }) {
    const changed = new Date(Date.now() - (opts.daysAgo ?? 400) * DAY);
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-R${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Ravi Kumar",
        phone: opts.phone,
        tradeLabel: "Pipe welder",
        preferredCountryCode: "AE",
        status: opts.status ?? "departed",
        statusChangedAt: changed,
        createdAt: new Date(Date.now() - (opts.createdDaysAgo ?? (opts.daysAgo ?? 400) + 60) * DAY),
        consentToContact: true,
      })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code });
    return row!;
  }

  async function worker(accountPhone: string, verified = true): Promise<SessionUser> {
    const user = await createUser({ displayName: "Ravi Kumar" });
    await db.update(s.users).set({ phone: accountPhone, phoneVerifiedAt: verified ? new Date() : null }).where(eq(s.users.id, user.id));
    return reloadUser(user.id);
  }

  const report = (input: Record<string, unknown>) => workerReturnSchema.parse({ trades: ["Pipe welder"], ...input });
  const rowOf = async (cvSubmissionId: string) => (await db.select().from(s.workerReturns).where(eq(s.workerReturns.cvSubmissionId, cvSubmissionId)))[0];
  // In write order: without ORDER BY PostgreSQL may return the rows in any order.
  const audits = async (entityId: string) => (await db.select({ action: s.auditLogs.action }).from(s.auditLogs).where(eq(s.auditLogs.entityId, entityId)).orderBy(s.auditLogs.id)).map((a) => a.action);
  const code = async (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string }) => e.code ?? String(e));

  it("lets a placed worker say they are back and alerts staff once", async () => {
    const p = phone();
    const placement = await cv({ phone: p });
    const user = await worker(p);
    const since = new Date(Date.now() - 1000);

    expect(await queries.getOwnReturnState(user)).toMatchObject({ kind: "linked", row: null });
    const first = await service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today, countryCodes: ["ae", "SA", "XX"], note: "Ready" }));
    expect(first).toEqual({ status: "available", alerted: true });

    const row = await rowOf(placement.id);
    expect(row).toMatchObject({ status: "available", source: "talent_portal", availableFrom: today, countryCodes: ["AE", "SA"], trades: ["Pipe welder"], workerNote: "Ready" });
    expect(row!.availableSince).not.toBeNull();
    expect(await queries.getOwnReturnState(user)).toMatchObject({ kind: "linked", row: { status: "available" } });

    const staff = (await tasksSince(since, "notifications.dispatch_staff")).filter((t) => t.payload.event === "returning.worker_back" && (t.payload.data as Record<string, unknown>).code === placement.code);
    expect(staff).toHaveLength(1);
    expect(staff[0]!.payload).toMatchObject({ permission: "candidates.manage", channels: ["in_app"] });
    const inbox = (await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "returning.worker_back" && (t.payload.data as Record<string, unknown>).code === placement.code);
    expect(inbox).toHaveLength(1);
    const data = JSON.stringify([staff[0]!.payload.data, inbox[0]!.payload.data]);
    expect(data).toContain(placement.code);
    expect(data).not.toContain(p);
    expect(data).not.toContain("Ready");

    // Changing only the wishes sends nothing new.
    const again = await service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today, trades: ["Welder", "Fitter"] }));
    expect(again).toEqual({ status: "available", alerted: false });
    expect((await tasksSince(since, "notifications.dispatch_staff")).filter((t) => t.payload.event === "returning.worker_back" && (t.payload.data as Record<string, unknown>).code === placement.code)).toHaveLength(1);
    expect(await audits(row!.id)).toEqual(["worker_return.reported", "worker_return.reported"]);
  });

  it("links only through a verified number and points a worker who applied again to that journey", async () => {
    const p = phone();
    await cv({ phone: p });
    expect(await code(service.reportReturnAsWorker(await worker(p, false), report({ situation: "back", availableFrom: today })))).toBe("not_found");

    const q = phone();
    const placement = await cv({ phone: q });
    await cv({ phone: q, status: "received", daysAgo: 5, createdDaysAgo: 5 });
    const user = await worker(q);
    expect(await queries.getOwnReturnState(user)).toMatchObject({ kind: "new_journey" });
    expect(await code(service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today })))).toBe("new_journey");
    expect(await rowOf(placement.id)).toBeUndefined();
  });

  it("checks dates on the server against the travel date and today", async () => {
    const p = phone();
    await cv({ phone: p, daysAgo: 30 });
    const user = await worker(p);
    expect(await code(service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: addDays(today, 400) })))).toBe("invalid_date");
    expect(await code(service.reportReturnAsWorker(user, report({ situation: "abroad", contractEndsOn: addDays(today, -40) })))).toBe("invalid_date");
    await expect(service.reportReturnAsWorker(user, report({ situation: "abroad", contractEndsOn: addDays(today, -40) }))).rejects.toMatchObject({ fieldErrors: { contractEndsOn: ["errors.contractEndsOn"] } });
  });

  it("reminds before the contract ends, once per date, and sends staff a digest", async () => {
    const p = phone();
    const placement = await cv({ phone: p, daysAgo: 300 });
    const user = await worker(p);
    expect(await service.reportReturnAsWorker(user, report({ situation: "abroad", contractEndsOn: addDays(today, 10) }))).toEqual({ status: "abroad", alerted: false });
    const before = await rowOf(placement.id);
    const since = new Date(Date.now() - 1000);

    const run = await service.runReturningWorkersDaily();
    expect(run.reminded).toBeGreaterThanOrEqual(1);
    const after = await rowOf(placement.id);
    expect(after!.remindedAt).not.toBeNull();
    expect(after!.updatedAt.getTime()).toBe(before!.updatedAt.getTime());
    const sent = (await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "returning.contract_ending" && String(t.payload.dedupeKey).includes(after!.id));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.payload).toMatchObject({ recipients: [{ userId: user.id }], link: "/talent/next-job" });
    // One staff digest a day (deduplicated by date, so a second run the same day adds none).
    expect((await tasksSince(new Date(0), "notifications.dispatch_staff")).filter((t) => t.payload.dedupeKey === `returning.contracts_ending:${today}`)).toHaveLength(1);

    await service.runReturningWorkersDaily();
    expect((await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "returning.contract_ending" && String(t.payload.dedupeKey).includes(after!.id))).toHaveLength(1);

    // A new date sends the reminder again.
    await service.reportReturnAsWorker(user, report({ situation: "abroad", contractEndsOn: addDays(today, 20) }));
    expect((await rowOf(placement.id))!.remindedAt).toBeNull();
  });

  it("lets the worker withdraw, once", async () => {
    const p = phone();
    const placement = await cv({ phone: p });
    const user = await worker(p);
    await service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today }));
    expect(await service.withdrawReturnAsWorker(user)).toEqual({ closed: 1 });
    expect(await rowOf(placement.id)).toMatchObject({ status: "closed", outcome: "not_looking", closedByUserId: user.id });
    expect(await code(service.withdrawReturnAsWorker(user))).toBe("nothing_open");
  });

  it("lets staff record, close as redeployed and reopen, on the latest placement only", async () => {
    const p = phone();
    const older = await cv({ phone: p, daysAgo: 900 });
    const placement = await cv({ phone: p, daysAgo: 400 });
    const staffInput = (cvSubmissionId: string) => staffReturnSchema.parse({ cvSubmissionId, situation: "back", availableFrom: today, trades: ["Pipe welder"], staffNote: "Called him" });

    expect(await code(service.saveReturnByStaff(viewer, staffInput(placement.id)))).toBe("forbidden");
    expect(await code(service.saveReturnByStaff(manager, staffInput(older.id)))).toBe("invalid_state");
    const pending = await cv({ phone: phone(), status: "visa", daysAgo: 10 });
    expect(await code(service.saveReturnByStaff(manager, staffInput(pending.id)))).toBe("invalid_state");

    const since = new Date(Date.now() - 1000);
    const saved = await service.saveReturnByStaff(manager, staffInput(placement.id));
    expect(await rowOf(placement.id)).toMatchObject({ status: "available", source: "staff", staffNote: "Called him" });
    expect((await tasksSince(since, "notifications.dispatch_staff")).filter((t) => t.payload.event === "returning.worker_back" && String(t.payload.dedupeKey).includes(saved.id))).toHaveLength(0);

    const newer = await cv({ phone: p, status: "received", daysAgo: 2, createdDaysAgo: 2 });
    const stranger = await cv({ phone: phone(), status: "received", daysAgo: 2, createdDaysAgo: 2 });
    expect(await code(service.closeReturn(manager, { id: saved.id, outcome: "redeployed", newCvSubmissionId: stranger.id }))).toBe("invalid");
    await service.closeReturn(manager, { id: saved.id, outcome: "redeployed", newCvSubmissionId: newer.id });
    expect(await rowOf(placement.id)).toMatchObject({ status: "closed", outcome: "redeployed", newCvSubmissionId: newer.id, closedByUserId: manager.user.id });
    expect(await code(service.closeReturn(manager, { id: saved.id, outcome: "other" }))).toBe("invalid_state");

    await service.reopenReturn(manager, { id: saved.id, availableFrom: today });
    expect(await rowOf(placement.id)).toMatchObject({ status: "available", outcome: null, closedAt: null, newCvSubmissionId: null });
    expect(await audits(saved.id)).toEqual(["worker_return.updated", "worker_return.closed", "worker_return.reopened"]);
  });

  it("lists, counts and flags returning workers for staff, and opens WhatsApp through a logged route", async () => {
    const p = phone();
    const placement = await cv({ phone: p });
    const user = await worker(p);
    // The worker now wants another trade than the one we placed them in, and named no country (any country).
    await service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today, trades: ["Pipe fitter"] }));
    const row = await rowOf(placement.id);

    const list = await queries.listReturningWorkers(manager, { tab: "available", q: placement.code });
    expect(list.map((i) => i.id)).toEqual([row!.id]);
    expect(list[0]!.cv.phoneMasked).not.toContain(p.slice(-6));
    expect(await queries.listReturningWorkers(manager, { tab: "coming", q: placement.code })).toEqual([]);
    expect((await queries.listReturningWorkers(manager, { tab: "available", q: placement.code, country: "SA" })).map((i) => i.id)).toEqual([row!.id]);
    expect((await queries.countReturningWorkers(manager)).available).toBeGreaterThanOrEqual(1);
    await expect(queries.listReturningWorkers(viewer, { tab: "available" })).rejects.toMatchObject({ code: "forbidden" });

    // A newer CV of the same worker carries the badge and moves up within the same score.
    const newer = await cv({ phone: p, status: "received", daysAgo: 1, createdDaysAgo: 1 });
    const flags = await queries.returningFlagsForCvs(manager, [placement.id, newer.id]);
    expect(flags.get(newer.id)).toMatchObject({ returnId: row!.id, status: "available", label: "Back · available now" });
    const ordered = await queries.withReturningOrder(manager, [
      { kind: "cv" as const, id: randomUUID(), score: 5 },
      { kind: "cv" as const, id: newer.id, score: 5 },
      { kind: "profile" as const, id: randomUUID(), score: 6 },
    ]);
    expect(ordered.items.map((i) => i.id)[1]).toBe(newer.id);
    expect(ordered.availableCount).toBe(1);

    expect(await code(service.returnWhatsappHref(manager, row!.id))).toBe("forbidden");
    const href = await service.returnWhatsappHref(caller, row!.id);
    expect(href.startsWith(`https://wa.me/${p.replace(/\D/g, "")}?text=`)).toBe(true);
    expect(decodeURIComponent(href)).toContain("Welcome back");
    expect(decodeURIComponent(href)).toContain("We placed you abroad as Pipe welder.");
    expect(decodeURIComponent(href)).not.toContain("Pipe fitter");
    const logged = await db.select().from(s.dataAccessLogs).where(and(eq(s.dataAccessLogs.subjectId, placement.id), eq(s.dataAccessLogs.actorUserId, caller.user.id)));
    expect(logged.map((l) => l.reason)).toEqual(["Returning worker: WhatsApp"]);

    await setFeatureFlag("ops.returning_workers", false, null);
    try {
      expect((await queries.returningFlagsForCvs(manager, [newer.id])).size).toBe(0);
    } finally {
      await setFeatureFlag("ops.returning_workers", true, null);
    }

    // With wanted countries recorded, only those countries match the filter.
    await service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today, countryCodes: ["AE"] }));
    expect(await queries.listReturningWorkers(manager, { tab: "available", q: placement.code, country: "SA" })).toEqual([]);
    expect((await queries.listReturningWorkers(manager, { tab: "available", q: placement.code, country: "AE" })).map((i) => i.id)).toEqual([row!.id]);
  });

  it("treats an open return left on an older placement as superseded once the worker travelled again", async () => {
    const p = phone();
    const placement = await cv({ phone: p });
    await service.reportReturnAsWorker(await worker(p), report({ situation: "back", availableFrom: today }));
    const row = await rowOf(placement.id);
    // Staff moved a new application to Departed without closing the old return; a rejected one came in later.
    const again = await cv({ phone: p, status: "departed", daysAgo: 5, createdDaysAgo: 40 });
    await cv({ phone: p, status: "not_suitable", daysAgo: 1, createdDaysAgo: 1 });
    const latestCv = await cv({ phone: p, status: "received", daysAgo: 1, createdDaysAgo: 1 });

    expect((await queries.returningFlagsForCvs(manager, [placement.id, again.id, latestCv.id])).size).toBe(0);
    expect(await queries.getCvReturnCard(manager, latestCv.id)).toMatchObject({ kind: "earlier", open: null });
    const [item] = await queries.listReturningWorkers(manager, { tab: "available", q: placement.code });
    expect(item).toMatchObject({ id: row!.id, isLatest: false, newerApplication: { id: again.id, status: "departed" } });
  });

  it("rate limits the worker's reports", async () => {
    const p = phone();
    await cv({ phone: p });
    const user = await worker(p);
    for (let i = 0; i < 10; i += 1) await service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today }));
    expect(await code(service.reportReturnAsWorker(user, report({ situation: "back", availableFrom: today })))).toBe("rate_limited");
  });

  it("sends no reminder while the setting is 0, and only the staff digest for a number without an account", async () => {
    const placement = await cv({ phone: phone(), daysAgo: 300 });
    await service.saveReturnByStaff(manager, staffReturnSchema.parse({ cvSubmissionId: placement.id, situation: "abroad", contractEndsOn: addDays(today, 5), trades: ["Pipe welder"] }));
    const since = new Date(Date.now() - 1000);

    await setSetting(REMIND_KEY, 0, null);
    try {
      expect((await service.runReturningWorkersDaily()).reminded).toBe(0);
      expect((await rowOf(placement.id))!.remindedAt).toBeNull();
    } finally {
      await setSetting(REMIND_KEY, 45, null);
    }

    expect((await service.runReturningWorkersDaily()).reminded).toBeGreaterThanOrEqual(1);
    const row = await rowOf(placement.id);
    expect(row!.remindedAt).not.toBeNull();
    expect((await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "returning.contract_ending" && String(t.payload.dedupeKey).includes(row!.id))).toHaveLength(0);
    expect((await tasksSince(new Date(0), "notifications.dispatch_staff")).filter((t) => t.payload.dedupeKey === `returning.contracts_ending:${today}`)).toHaveLength(1);
  });

  it("puts the work history together from our own records, with assessments only for assessors", async () => {
    const p = phone();
    const older = await cv({ phone: p, daysAgo: 900 });
    const placement = await cv({ phone: p, daysAgo: 400 });
    await db.insert(s.employerFeedback).values({ cvSubmissionId: older.id, code: `EF${randomUUID().slice(0, 10)}`, status: "answered", answeredAt: new Date(), workQuality: 4, conduct: 5, wouldRehire: true, comments: "Private words" });
    await db.insert(s.workerCheckins).values([
      { cvSubmissionId: placement.id, dayMark: 7, code: `CK${randomUUID().slice(0, 10)}`, status: "answered", answeredAt: new Date(), reachedSafely: true, paidOnTime: true, treatedWell: true },
      { cvSubmissionId: placement.id, dayMark: 30, code: `CK${randomUUID().slice(0, 10)}`, status: "needs_help", answeredAt: new Date(), reachedSafely: true, paidOnTime: false, treatedWell: true },
      { cvSubmissionId: placement.id, dayMark: 90, code: `CK${randomUUID().slice(0, 10)}`, status: "sent" },
    ]);
    const { candidateId } = await createCandidate(await worker(p));
    await db.insert(s.skillAssessments).values({
      code: `SA${randomUUID().slice(0, 10)}`,
      candidateId,
      trade: "Pipe welder",
      process: "SMAW",
      position: "6G",
      standardReference: "VSG-WPS-01",
      scheduledAt: new Date(),
      status: "completed",
      result: "pass",
      completedAt: new Date(),
    });
    const assessor = staffContext(await createUser({ isStaff: true, displayName: "Returns assessor" }), ["candidates.view", "candidates.manage", "recruitment.assessments"]);

    const history = (await queries.workHistoryForCvs(manager, [placement.id])).get(placement.id)!;
    expect(history).toMatchObject({ placements: 2, checkins: { answered: 2, problems: 1 }, assessments: null });
    expect(history.feedback).toEqual([expect.objectContaining({ cvCode: older.code, workQuality: 4, conduct: 5, wouldRehire: true })]);
    expect(JSON.stringify(history)).not.toContain("Private words");
    const withTests = (await queries.workHistoryForCvs(assessor, [placement.id])).get(placement.id)!;
    expect(withTests.assessments).toEqual([expect.objectContaining({ trade: "Pipe welder", standardReference: "VSG-WPS-01", result: "pass" })]);
    await expect(queries.workHistoryForCvs(viewer, [placement.id])).rejects.toMatchObject({ code: "forbidden" });

    // The CV page card: the latest placement manages the return, an older one points to it, a newer application shows the history.
    expect(await queries.getCvReturnCard(manager, placement.id)).toMatchObject({ kind: "placement", isLatest: true, row: null });
    expect(await queries.getCvReturnCard(manager, older.id)).toMatchObject({ kind: "placement", isLatest: false, latest: { id: placement.id } });
    const newer = await cv({ phone: p, status: "received", daysAgo: 1, createdDaysAgo: 1 });
    const card = await queries.getCvReturnCard(manager, newer.id);
    expect(card).toMatchObject({ kind: "earlier", history: { placements: 2 } });
    expect(card?.kind === "earlier" ? card.placements.map((c) => c.id).sort() : []).toEqual([older.id, placement.id].sort());
    expect(await queries.getCvReturnCard(manager, placement.id)).toMatchObject({ kind: "placement", newerApplications: [{ id: newer.id }] });
    expect(await queries.getCvReturnCard(manager, (await cv({ phone: phone(), status: "received", daysAgo: 1 })).id)).toBeNull();
  });

  it("expires untouched rows after a year and deletes closed rows a year later, even while switched off", async () => {
    const yearAgo = new Date(Date.now() - 366 * DAY);
    const stale = await cv({ phone: phone(), daysAgo: 800 });
    const old = await cv({ phone: phone(), daysAgo: 800 });
    const [staleRow] = await db
      .insert(s.workerReturns)
      .values({ cvSubmissionId: stale.id, status: "available", source: "staff", availableFrom: addDays(today, -366), availableSince: yearAgo, updatedAt: yearAgo })
      .returning({ id: s.workerReturns.id });
    const [oldRow] = await db
      .insert(s.workerReturns)
      .values({ cvSubmissionId: old.id, status: "closed", source: "staff", outcome: "not_looking", closedAt: yearAgo, updatedAt: yearAgo })
      .returning({ id: s.workerReturns.id });
    // Abroad and untouched for a year: kept while the contract runs, expired once it ended a year ago.
    const running = await cv({ phone: phone(), daysAgo: 800 });
    const ended = await cv({ phone: phone(), daysAgo: 800 });
    await db.insert(s.workerReturns).values([
      { cvSubmissionId: running.id, status: "abroad", source: "staff", contractEndsOn: addDays(today, 200), updatedAt: yearAgo },
      { cvSubmissionId: ended.id, status: "abroad", source: "staff", contractEndsOn: addDays(today, -400), updatedAt: yearAgo },
    ]);

    await setFeatureFlag("ops.returning_workers", false, null);
    try {
      const run = await service.runReturningWorkersDaily();
      expect(run.reminded).toBe(0);
      expect(run.expired).toBeGreaterThanOrEqual(1);
      expect(run.deleted).toBeGreaterThanOrEqual(1);
    } finally {
      await setFeatureFlag("ops.returning_workers", true, null);
    }
    expect(await rowOf(stale.id)).toMatchObject({ status: "closed", outcome: "expired", closedByUserId: null });
    expect(await rowOf(old.id)).toBeUndefined();
    expect(await rowOf(running.id)).toMatchObject({ status: "abroad", outcome: null });
    expect(await rowOf(ended.id)).toMatchObject({ status: "closed", outcome: "expired" });
    expect(await audits(staleRow!.id)).toEqual(["worker_return.expired"]);
    expect(await audits(oldRow!.id)).toEqual(["worker_return.removed"]);
  });
});
