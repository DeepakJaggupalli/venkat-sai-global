/**
 * Integration tests for the "I need help" button and the urgent help queue against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_help
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_help npx vitest run --project integration src/modules/help-requests
 *   node scripts/test-db.mjs vsg_test_help --drop
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Help requests (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, asc, eq, sql } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setSetting } = await import("@/modules/settings");
  const { createUser, reloadUser, staffContext } = await import("@/modules/organizations/testing");
  const { generateVerificationCode } = await import("@/modules/training/certificates");
  const service = await import("./service");
  const queries = await import("./queries");
  const { helpRequestFormSchema } = await import("./schemas");
  const { HELP_KIND_LABELS } = await import("./labels");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type FormInput = import("./schemas").HelpRequestFormInput;

  const SECRET = "Employer took my passport (integration test)";
  const INBOX = "inbox@vsg-test.invalid";
  let manager: StaffContext;
  let viewer: StaffContext;
  let colleagueId = "";
  let orgId = "";
  // The business inbox setting is shared with the other suites in the test database: restored afterwards.
  const INBOX_KEY = "notifications.business_inbox_email";
  let savedInbox: (typeof s.platformSettings.$inferSelect)[] = [];

  beforeAll(async () => {
    savedInbox = await db.select().from(s.platformSettings).where(eq(s.platformSettings.key, INBOX_KEY));
    await db
      .insert(s.countries)
      .values([
        { code: "AE", name: "United Arab Emirates" },
        { code: "SA", name: "Saudi Arabia" },
      ])
      .onConflictDoNothing();
    const [org] = await db
      .insert(s.organizations)
      .values({ type: "employer", name: "Help test employer", slug: `help-test-${randomUUID().slice(0, 8)}` })
      .returning({ id: s.organizations.id });
    orgId = org!.id;
    await setSetting(INBOX_KEY, INBOX, null);
    manager = staffContext(await createUser({ isStaff: true, displayName: "Help manager" }), ["candidates.view", "candidates.manage"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Help viewer" }), ["candidates.view"]);
    // A colleague who can be assigned: assignment checks the database roles, not an in-memory context.
    const colleague = await createUser({ isStaff: true, displayName: "Help colleague" });
    const [role] = await db
      .insert(s.roles)
      .values({ scope: "platform", key: `help-test-${randomUUID().slice(0, 8)}`, name: "Help test", permissions: ["candidates.manage"] })
      .returning({ id: s.roles.id });
    await db.insert(s.userRoles).values({ userId: colleague.id, roleId: role!.id });
    colleagueId = colleague.id;
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(eq(s.platformSettings.key, INBOX_KEY));
    if (savedInbox.length) await db.insert(s.platformSettings).values(savedInbox);
    await pool.end();
  });

  const ip = () => `test-${randomUUID()}`;
  const phone = () => `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const form = (input: Record<string, unknown>): FormInput => helpRequestFormSchema.parse(input);

  async function cv(opts: { phone?: string } = {}) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-H${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Ravi Kumar",
        phone: opts.phone ?? phone(),
        tradeLabel: "Pipe welder",
        preferredCountryCode: "AE",
        status: "departed",
        statusChangedAt: new Date(Date.now() - 8 * 86_400_000),
        consentToContact: true,
        placedOrganizationId: orgId,
      })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code, phone: s.cvSubmissions.phone });
    return row!;
  }

  async function linkFor(cvSubmissionId: string) {
    const [row] = await db.insert(s.workerCheckins).values({ cvSubmissionId, dayMark: 7, code: generateVerificationCode() }).returning({ code: s.workerCheckins.code });
    return row!.code;
  }

  async function request(code: string) {
    const [row] = await db.select().from(s.helpRequests).where(eq(s.helpRequests.code, code));
    return row!;
  }

  async function events(helpRequestId: string) {
    return db.select().from(s.helpRequestEvents).where(eq(s.helpRequestEvents.helpRequestId, helpRequestId)).orderBy(asc(s.helpRequestEvents.createdAt), asc(s.helpRequestEvents.id));
  }

  type Job = { type: string; queue: string; payload: Record<string, unknown>; runAt: Date };
  /** Tasks queued for one request (alerts carry its admin link; the reminder carries its id). */
  async function jobsFor(helpRequestId: string): Promise<Job[]> {
    const rows = await db.execute<Job>(
      sql`select type, queue, payload, run_at as "runAt" from background_jobs where payload->>'link' = ${`/admin/help-requests/${helpRequestId}`} or payload->>'helpRequestId' = ${helpRequestId} order by id`,
    );
    return rows.rows;
  }
  const staffAlerts = (jobs: Job[]) => jobs.filter((j) => j.type === "notifications.dispatch_staff");
  const inboxCopies = (jobs: Job[]) => jobs.filter((j) => j.type === "notifications.dispatch" && JSON.stringify(j.payload.recipients).includes(INBOX));

  async function expectCode(promise: Promise<unknown>, code: string) {
    await expect(promise).rejects.toMatchObject({ code });
  }

  async function raise(kind = "salary") {
    const worker = await cv();
    const link = await linkFor(worker.id);
    const result = await service.raiseFromCheckinLink(link, form({ kind }), { ipHash: ip() });
    return { worker, link, result, row: await request(result.code) };
  }

  it("opens one request from the check-in link, alerts staff and the inbox on the urgent queue, and schedules one reminder", async () => {
    const worker = await cv();
    const link = await linkFor(worker.id);
    const before = Date.now();
    const result = await service.raiseFromCheckinLink(link.toLowerCase(), form({ kind: "unsafe", message: `  ${SECRET}  ` }), { ipHash: ip(), locale: "te" });
    expect(result).toMatchObject({ merged: false, phoneLast4: worker.phone.slice(-4) });
    expect(result.code).toMatch(/^VSG-HLP-\d{6}$/);

    const row = await request(result.code);
    expect(row).toMatchObject({ source: "checkin_link", status: "open", kind: "unsafe", cvSubmissionId: worker.id, requesterUserId: null, contactPhone: worker.phone, countryCode: "AE", locale: "te", message: SECRET });
    expect((await events(row.id)).map((e) => e.action)).toEqual(["created"]);

    const [audit] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, row.id), eq(s.auditLogs.action, "help_request.created")));
    expect(audit).toMatchObject({ actorType: "anonymous", metadata: { code: row.code, kind: "unsafe", source: "checkin_link" } });

    const jobs = await jobsFor(row.id);
    const [staff] = staffAlerts(jobs);
    const [inbox] = inboxCopies(jobs);
    expect(staffAlerts(jobs)).toHaveLength(1);
    expect(staff).toMatchObject({ queue: "urgent", payload: { event: "help.requested", permission: "candidates.manage", channels: ["in_app", "email", "sms", "whatsapp"] } });
    expect(staff!.payload.data).toMatchObject({ forStaff: true, code: row.code, name: "Ravi Kumar", kindText: HELP_KIND_LABELS.unsafe, countryName: "United Arab Emirates", trade: "Pipe welder", employer: "Help test employer", via: "Check-in link" });
    expect(inbox).toMatchObject({ queue: "urgent", payload: { channels: ["email"], data: { phone: worker.phone } } });
    const reminders = jobs.filter((j) => j.type === "help_requests.remind");
    expect(reminders).toHaveLength(1);
    const delay = new Date(reminders[0]!.runAt).getTime() - before;
    expect(delay).toBeGreaterThan(29 * 60_000);
    expect(delay).toBeLessThan(31 * 60_000);
    // The worker's words never travel in an alert; the staff alert carries no phone number.
    for (const job of jobs) expect(JSON.stringify(job.payload)).not.toContain("passport");
    expect(JSON.stringify(staff!.payload)).not.toContain(worker.phone);

    // The check-in page only learns the last 4 digits and the open request.
    const context = await queries.getCheckinHelpContext(link);
    expect(context).toEqual({ cvSubmissionId: worker.id, phoneLast4: worker.phone.slice(-4), countryCode: "AE", openRequest: { code: row.code, status: "open", createdAt: row.createdAt } });
  });

  it("adds a second press to the open request and alerts again only for a new problem or after 10 minutes", async () => {
    const { link, row } = await raise("salary");
    const again = await service.raiseFromCheckinLink(link, form({ kind: "salary", message: "Still not paid", whatsappPhone: "+971 50 123 4567" }), { ipHash: ip() });
    expect(again).toMatchObject({ code: row.code, merged: true });
    expect(staffAlerts(await jobsFor(row.id))).toHaveLength(1);
    expect(await request(row.code)).toMatchObject({ kind: "salary", whatsappPhone: "+971501234567", message: "Still not paid" });

    await service.raiseFromCheckinLink(link, form({ kind: "health" }), { ipHash: ip() });
    let alerts = staffAlerts(await jobsFor(row.id));
    expect(alerts).toHaveLength(2);
    expect(alerts[1]!.payload.data).toMatchObject({ update: true, kindChanged: true, kindText: HELP_KIND_LABELS.health });
    expect((await request(row.code)).kind).toBe("health");

    await db.update(s.helpRequests).set({ lastAlertedAt: new Date(Date.now() - 11 * 60_000) }).where(eq(s.helpRequests.id, row.id));
    await service.raiseFromCheckinLink(link, form({ kind: "health" }), { ipHash: ip() });
    alerts = staffAlerts(await jobsFor(row.id));
    expect(alerts).toHaveLength(3);
    expect((await events(row.id)).map((e) => e.action)).toEqual(["created", "worker_update", "worker_update", "worker_update"]);
    expect((await jobsFor(row.id)).filter((j) => j.type === "help_requests.remind")).toHaveLength(1);
  });

  it("makes one request when the button is pressed several times at once", async () => {
    const worker = await cv();
    const link = await linkFor(worker.id);
    const results = await Promise.all([0, 1, 2].map(() => service.raiseFromCheckinLink(link, form({ kind: "unsafe" }), { ipHash: ip() })));
    expect(new Set(results.map((r) => r.code)).size).toBe(1);
    expect(results.filter((r) => !r.merged)).toHaveLength(1);
    const rows = await db.select().from(s.helpRequests).where(eq(s.helpRequests.cvSubmissionId, worker.id));
    expect(rows).toHaveLength(1);
    expect((await events(rows[0]!.id)).map((e) => e.action).sort()).toEqual(["created", "worker_update", "worker_update"]);
  });

  it("refuses unknown links, a country not on the list and a bad number, and limits presses per link", async () => {
    await expectCode(service.raiseFromCheckinLink("ZZZZZZZZZZZZ", form({ kind: "other" }), { ipHash: ip() }), "not_found");
    await expectCode(service.raiseFromCheckinLink("bad", form({ kind: "other" }), { ipHash: ip() }), "not_found");

    const worker = await cv();
    const link = await linkFor(worker.id);
    await expectCode(service.raiseFromCheckinLink(link, form({ kind: "other", countryCode: "ZZ" }), { ipHash: ip() }), "invalid_country");
    await expectCode(service.raiseFromCheckinLink(link, form({ kind: "other", contactPhone: "call me" }), { ipHash: ip() }), "invalid_phone");
    expect(await db.select().from(s.helpRequests).where(eq(s.helpRequests.cvSubmissionId, worker.id))).toHaveLength(0);

    const local = await service.raiseFromCheckinLink(link, form({ kind: "other", countryCode: "sa", contactPhone: "050 123 4567" }), { ipHash: ip() });
    expect(await request(local.code)).toMatchObject({ countryCode: "SA", contactPhone: "+966501234567" });
    for (let i = 0; i < 3; i++) await service.raiseFromCheckinLink(link, form({ kind: "other" }), { ipHash: ip() });
    await expectCode(service.raiseFromCheckinLink(link, form({ kind: "other" }), { ipHash: ip() }), "rate_limited");
  });

  it("links a People Portal account to its CV by verified phone only and needs a number when there is none", async () => {
    const worker = await cv();
    const link = await linkFor(worker.id);
    const fromLink = await service.raiseFromCheckinLink(link, form({ kind: "salary" }), { ipHash: ip() });

    const account = await createUser({ displayName: "Worker account" });
    await db.update(s.users).set({ phone: worker.phone, phoneVerifiedAt: new Date() }).where(eq(s.users.id, account.id));
    const verified = await reloadUser(account.id);
    const fromPortal = await service.raiseFromPortal(verified, form({ kind: "passport" }), { ipHash: ip() });
    expect(fromPortal).toMatchObject({ code: fromLink.code, merged: true });
    const context = await queries.getPortalHelpContext(verified);
    expect(context.linkedCv?.id).toBe(worker.id);
    expect(context.openRequest?.code).toBe(fromLink.code);

    const other = await cv();
    const unverified = await createUser({ displayName: "Unverified account" });
    await db.update(s.users).set({ phone: other.phone, phoneVerifiedAt: null }).where(eq(s.users.id, unverified.id));
    const own = await service.raiseFromPortal(await reloadUser(unverified.id), form({ kind: "health" }), { ipHash: ip() });
    expect(await request(own.code)).toMatchObject({ source: "talent_portal", cvSubmissionId: null, requesterUserId: unverified.id, contactPhone: other.phone });

    const noPhone = await createUser({ displayName: "No phone account" });
    await expectCode(service.raiseFromPortal(noPhone, form({ kind: "other" }), { ipHash: ip() }), "phone_required");
    const typed = await service.raiseFromPortal(noPhone, form({ kind: "other", contactPhone: "+91 98765 43210" }), { ipHash: ip() });
    expect(typed).toMatchObject({ merged: false, phoneLast4: "3210" });
    expect((await queries.getPortalHelpContext(noPhone)).history.map((h) => h.code)).toEqual([typed.code]);
  });

  it("lets staff with candidates.manage take, assign, note and resolve; a new press after that opens a new request", async () => {
    const { link, row } = await raise("unsafe");
    await expectCode(queries.listHelpRequests(viewer, "open"), "forbidden");
    await expectCode(service.takeHelpRequest(viewer, row.id), "forbidden");
    await expectCode(queries.getHelpRequestDetail(viewer, row.id), "forbidden");

    expect((await queries.listHelpRequests(manager, "open")).map((r) => r.code)).toContain(row.code);
    await service.takeHelpRequest(manager, row.id);
    expect(await request(row.code)).toMatchObject({ status: "in_progress", assignedToUserId: manager.user.id, acknowledgedAt: expect.any(Date) });

    await expect(service.assignHelpRequest(manager, row.id, viewer.user.id)).rejects.toMatchObject({ fieldErrors: { assigneeUserId: expect.any(Array) } });
    await service.assignHelpRequest(manager, row.id, colleagueId);
    expect((await request(row.code)).assignedToUserId).toBe(colleagueId);
    const assigned = (await jobsFor(row.id)).filter((j) => j.type === "notifications.dispatch" && j.payload.event === "work.assigned");
    expect(assigned).toHaveLength(1);
    expect(assigned[0]).toMatchObject({ queue: "urgent", payload: { recipients: [{ userId: colleagueId }], data: { code: row.code, priority: "urgent" } } });

    // Once someone works on it, a new problem alerts the assignee only.
    await service.raiseFromCheckinLink(link, form({ kind: "health" }), { ipHash: ip() });
    const update = (await jobsFor(row.id)).filter((j) => j.payload.event === "help.requested" && (j.payload.data as Record<string, unknown>).update);
    expect(update).toHaveLength(1);
    expect(update[0]).toMatchObject({ type: "notifications.dispatch", payload: { recipients: [{ userId: colleagueId }], channels: ["in_app", "email", "sms", "whatsapp"] } });

    await service.addHelpRequestNote(manager, row.id, "  Called him; employer agreed  ");
    await service.resolveHelpRequest(manager, row.id, { outcome: "helped", note: "Passport returned" });
    expect(await request(row.code)).toMatchObject({ status: "resolved", outcome: "helped", resolutionNote: "Passport returned", resolvedByUserId: manager.user.id, resolvedAt: expect.any(Date) });
    await expectCode(service.resolveHelpRequest(manager, row.id, { outcome: "helped", note: "Again" }), "invalid_state");
    await expectCode(service.takeHelpRequest(manager, row.id), "invalid_state");

    const detail = await queries.getHelpRequestDetail(manager, row.id);
    expect(detail?.events.map((e) => e.action)).toEqual(["resolved", "note", "worker_update", "assigned", "assigned", "created"]);
    expect(detail?.events.find((e) => e.action === "note")?.note).toBe("Called him; employer agreed");
    expect(detail?.employer?.name).toBe("Help test employer");
    const logs = await db.select().from(s.dataAccessLogs).where(and(eq(s.dataAccessLogs.subjectId, row.id), eq(s.dataAccessLogs.actorUserId, manager.user.id)));
    expect(logs.length).toBeGreaterThan(0);
    expect((await queries.listHelpRequests(manager, "resolved")).map((r) => r.code)).toContain(row.code);

    const next = await service.raiseFromCheckinLink(link, form({ kind: "other" }), { ipHash: ip() });
    expect(next.merged).toBe(false);
    expect(next.code).not.toBe(row.code);
  });

  it("reminds once when nobody took the request, never after someone did", async () => {
    const { row } = await raise("passport");
    const later = new Date(row.createdAt.getTime() + 31 * 60_000);
    expect(await service.remindIfUnattended(row.id, later)).toBe(true);
    expect(await service.remindIfUnattended(row.id, later)).toBe(false);
    expect(await request(row.code)).toMatchObject({ remindedAt: later, status: "open" });
    const reminders = staffAlerts(await jobsFor(row.id)).filter((j) => (j.payload.data as Record<string, unknown>).reminder);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ queue: "urgent", payload: { channels: ["in_app", "email", "sms", "whatsapp"], data: { waiting: "31 minutes", code: row.code } } });

    const taken = await raise("unsafe");
    await service.takeHelpRequest(manager, taken.row.id);
    expect(await service.remindIfUnattended(taken.row.id)).toBe(false);
    expect(await service.remindIfUnattended(randomUUID())).toBe(false);
  });
});
