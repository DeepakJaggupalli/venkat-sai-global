/**
 * Integration tests for "Verify our staff" and fake job reports against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_staffcheck
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_staffcheck npx vitest run --project integration src/modules/staff-check
 *   node scripts/test-db.mjs vsg_test_staffcheck --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");
const STORAGE_DIR = path.resolve(process.env.VSG_TEST_STORAGE_DIR ?? path.join(process.cwd(), "..", "VenkatSaiGlobal-work", "docs-test", "storage-staff-check"));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("verify our staff (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }
  Object.assign(process.env, { STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: STORAGE_DIR, CLAMAV_HOST: "" });

  const { and, asc, eq, sql } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createUser, staffContext } = await import("@/modules/organizations/testing");
  const service = await import("./service");
  const queries = await import("./queries");
  const { fraudReportSchema, staffVerificationFormSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;

  const INBOX = "staff-check-inbox@vsg-test.invalid";
  const INBOX_KEY = "notifications.business_inbox_email";
  let savedInbox: (typeof s.platformSettings.$inferSelect)[] = [];
  let admin: StaffContext;
  let viewer: StaffContext;

  const ip = () => `test-${randomUUID()}`;
  const phone = () => `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const staffId = () => `T${randomUUID().replace(/-/g, "").slice(0, 9).toUpperCase()}`;
  const email = () => `staff-${randomUUID().slice(0, 8)}@vsg-test.invalid`;
  const png = () => sharp({ create: { width: 40, height: 20, channels: 3, background: "#16a6a1" } }).png().toBuffer();

  beforeAll(async () => {
    savedInbox = await db.select().from(s.platformSettings).where(eq(s.platformSettings.key, INBOX_KEY));
    await setSetting(INBOX_KEY, INBOX, null);
    await setFeatureFlag("site.staff_check", true, null);
    admin = staffContext(await createUser({ isStaff: true, displayName: "Staff check admin" }));
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Staff check viewer" }), ["users.view"]);
  });

  afterAll(async () => {
    await setFeatureFlag("site.staff_check", true, null);
    await db.delete(s.platformSettings).where(eq(s.platformSettings.key, INBOX_KEY));
    if (savedInbox.length) await db.insert(s.platformSettings).values(savedInbox);
    await pool.end();
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
  });

  /** A listed team member with one phone, one email and one staff ID (all unique to this run). */
  async function listMember(opts: { name?: string } = {}) {
    const account = await createUser({ isStaff: true, displayName: "Listed member" });
    const values = { phone: phone(), email: email(), staffId: staffId() };
    const input = staffVerificationFormSchema.parse({
      userId: account.id,
      publicName: opts.name ?? `Ravi ${randomUUID().slice(0, 6)}`,
      publicRole: "Recruitment coordinator",
      phones: values.phone,
      emails: values.email,
      staffIds: values.staffId,
      consentConfirmed: "on",
    });
    const { id } = await service.saveStaffVerification(admin, input);
    return { id, account, input, ...values };
  }

  const report = (input: Record<string, unknown>) => fraudReportSchema.parse({ kind: "asked_money", paidMoney: "no", details: "He asked me for money for a visa.", ...input });
  const ticketByCode = async (code: string) => (await db.select().from(s.supportTickets).where(eq(s.supportTickets.code, code)))[0]!;
  const messagesOf = (ticketId: string) => db.select().from(s.ticketMessages).where(eq(s.ticketMessages.ticketId, ticketId)).orderBy(asc(s.ticketMessages.createdAt));

  // ---------------------------------------------------------------- Command Centre

  it("adds a team member with canonical identifiers, and audits it", async () => {
    const m = await listMember();
    const detail = await queries.getStaffVerification(viewer, m.id);
    expect(detail).toMatchObject({ state: "shown", isListed: true, publicRole: "Recruitment coordinator", createdByName: "Staff check admin" });
    expect(detail!.identifiers).toEqual({ phone: [m.phone], email: [m.email], staff_id: [m.staffId] });
    const list = await queries.listStaffVerifications(viewer);
    expect(list.find((r) => r.id === m.id)?.counts).toEqual({ phone: 1, email: 1, staff_id: 1 });
    const [log] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, m.id), eq(s.auditLogs.action, "staff_verification.created")));
    expect(log?.metadata).toMatchObject({ agreed: true });
  });

  it("refuses a second entry for the same account, a contact another member has and office contacts", async () => {
    const m = await listMember();
    const again = staffVerificationFormSchema.parse({ userId: m.account.id, publicName: "Again", publicRole: "Again", staffIds: staffId(), consentConfirmed: "on" });
    await expect(service.saveStaffVerification(admin, again)).rejects.toMatchObject({ fieldErrors: { userId: ["Already listed"] } });

    const other = await createUser({ isStaff: true });
    const taken = staffVerificationFormSchema.parse({ userId: other.id, publicName: "Other", publicRole: "Other", phones: m.phone, consentConfirmed: "on" });
    await expect(service.saveStaffVerification(admin, taken)).rejects.toMatchObject({ fieldErrors: { phones: [expect.stringContaining("already confirms")] } });

    const office = await queries.officeContacts();
    const officePhone = staffVerificationFormSchema.parse({ userId: other.id, publicName: "Other", publicRole: "Other", phones: office.phones[0]!.e164, consentConfirmed: "on" });
    await expect(service.saveStaffVerification(admin, officePhone)).rejects.toMatchObject({ fieldErrors: { phones: [expect.stringContaining("office phone number")] } });
  });

  it("only adds active staff accounts", async () => {
    const worker = await createUser();
    const input = staffVerificationFormSchema.parse({ userId: worker.id, publicName: "Worker", publicRole: "None", staffIds: staffId(), consentConfirmed: "on" });
    await expect(service.saveStaffVerification(admin, input)).rejects.toMatchObject({ fieldErrors: { userId: ["Not an active staff account"] } });
  });

  it("edits a member and replaces their contacts", async () => {
    const m = await listMember();
    const newPhone = phone();
    await service.saveStaffVerification(admin, staffVerificationFormSchema.parse({ id: m.id, publicName: "Ravi K", publicRole: "Team lead", phones: newPhone }));
    const detail = await queries.getStaffVerification(admin, m.id);
    expect(detail).toMatchObject({ publicName: "Ravi K", publicRole: "Team lead" });
    expect(detail!.identifiers).toEqual({ phone: [newPhone], email: [], staff_id: [] });
    expect(await service.checkStaffIdentifier(m.phone, { ipHash: ip() })).toEqual({ status: "not_found" });
  });

  it("needs users.manage for changes and users.view to read", async () => {
    const m = await listMember();
    await expect(service.setStaffVerificationListed(viewer, m.id, false)).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.removeStaffVerification(viewer, m.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.saveStaffVerification(viewer, m.input)).rejects.toMatchObject({ code: "forbidden" });
    await expect(queries.staffUserOptions(viewer)).rejects.toMatchObject({ code: "forbidden" });
    const outsider = staffContext(await createUser({ isStaff: true }), ["support.view"]);
    await expect(queries.listStaffVerifications(outsider)).rejects.toMatchObject({ code: "forbidden" });
    await expect(queries.getStaffVerification(outsider, m.id)).rejects.toMatchObject({ code: "forbidden" });
    expect(await queries.countOpenFraudReports(viewer)).toBeNull();
    expect(typeof (await queries.countOpenFraudReports(outsider))).toBe("number");
    expect((await queries.staffUserOptions(admin)).some((o) => o.value === m.account.id)).toBe(false);
  });

  // ---------------------------------------------------------------- public check

  it("confirms a shown member by phone, email or staff ID in any typing", async () => {
    const m = await listMember({ name: "Lakshmi Devi" });
    const expected = { status: "staff", name: "Lakshmi Devi", role: "Recruitment coordinator" };
    expect(await service.checkStaffIdentifier(m.phone.replace("+91", ""), { ipHash: ip() })).toEqual({ ...expected, matchedBy: "phone" });
    expect(await service.checkStaffIdentifier(` ${m.email.toUpperCase()} `, { ipHash: ip() })).toEqual({ ...expected, matchedBy: "email" });
    expect(await service.checkStaffIdentifier(`${m.staffId.slice(0, 3).toLowerCase()}-${m.staffId.slice(3)}`, { ipHash: ip() })).toEqual({ ...expected, matchedBy: "staff_id" });
  });

  it("confirms office contacts and answers not found for everything else", async () => {
    const office = await queries.officeContacts();
    expect(await service.checkStaffIdentifier(office.phones[0]!.e164, { ipHash: ip() })).toEqual({ status: "office", kind: "phone" });
    expect(await service.checkStaffIdentifier(office.emails[0]!, { ipHash: ip() })).toEqual({ status: "office", kind: "email" });
    expect(await service.checkStaffIdentifier(phone(), { ipHash: ip() })).toEqual({ status: "not_found" });
    await expect(service.checkStaffIdentifier("ab", { ipHash: ip() })).rejects.toMatchObject({ code: "invalid_query" });
  });

  it("answers not found for hidden members, suspended accounts and former staff", async () => {
    const hidden = await listMember();
    await service.setStaffVerificationListed(admin, hidden.id, false);
    expect(await service.checkStaffIdentifier(hidden.phone, { ipHash: ip() })).toEqual({ status: "not_found" });
    expect((await queries.getStaffVerification(admin, hidden.id))?.state).toBe("hidden");
    await service.setStaffVerificationListed(admin, hidden.id, true);
    expect((await service.checkStaffIdentifier(hidden.phone, { ipHash: ip() })).status).toBe("staff");

    const suspended = await listMember();
    await db.update(s.users).set({ status: "suspended" }).where(eq(s.users.id, suspended.account.id));
    expect(await service.checkStaffIdentifier(suspended.staffId, { ipHash: ip() })).toEqual({ status: "not_found" });
    expect((await queries.getStaffVerification(admin, suspended.id))?.state).toBe("not_active");

    const former = await listMember();
    await db.update(s.users).set({ isStaff: false }).where(eq(s.users.id, former.account.id));
    expect(await service.checkStaffIdentifier(former.email, { ipHash: ip() })).toEqual({ status: "not_found" });
  });

  it("rate-limits checks per network and logs it", async () => {
    const hash = ip();
    for (let i = 0; i < 15; i += 1) await service.checkStaffIdentifier(phone(), { ipHash: hash });
    await expect(service.checkStaffIdentifier(phone(), { ipHash: hash })).rejects.toMatchObject({ code: "rate_limited" });
    const events = await db.execute<{ n: number }>(sql`select count(*)::int as n from security_events where type = 'form_rate_limited' and metadata->>'ipHash' = ${hash}`);
    expect(events.rows[0]?.n).toBe(1);
  });

  it("is off with the switch", async () => {
    await setFeatureFlag("site.staff_check", false, null);
    try {
      await expect(service.checkStaffIdentifier(phone(), { ipHash: ip() })).rejects.toMatchObject({ code: "feature_off" });
      await expect(service.submitFraudReport(report({}), null, { ipHash: ip(), user: null })).rejects.toMatchObject({ code: "feature_off" });
    } finally {
      await setFeatureFlag("site.staff_check", true, null);
    }
  });

  // ---------------------------------------------------------------- reports

  it("files an anonymous report with a screenshot as a high-priority fraud ticket", async () => {
    const since = new Date();
    const data = await png();
    const hash = ip();
    const { code } = await service.submitFraudReport(report({ suspect: "www.fake-jobs.example", locale: "te" }), { data, name: "chat.png", type: "image/png" }, { ipHash: hash, user: null });
    expect(code).toMatch(/^VSG-TKT-\d+$/);
    const ticket = await ticketByCode(code!);
    expect(ticket).toMatchObject({ category: "fraud_report", priority: "high", portal: "public", channel: "web", requesterUserId: null, requesterName: null, requesterEmail: null, requesterPhone: null, ipHash: hash, subject: "Fake job report: www.fake-jobs.example" });
    const [first, ...rest] = await messagesOf(ticket.id);
    expect(rest).toEqual([]);
    expect(first!.body).toContain("Reporter's language: Telugu");
    expect(first!.attachmentFileIds).toHaveLength(1);
    const [file] = await db.select().from(s.files).where(eq(s.files.id, first!.attachmentFileIds[0]!));
    expect(file).toMatchObject({ purpose: "ticket_attachment", ownerUserId: null, visibility: "private", mimeType: "image/png" });
    expect(file!.metadata).toMatchObject({ source: "fraud_report" });

    const jobs = await db.execute<{ type: string; payload: Record<string, unknown> }>(
      sql`select type, payload from background_jobs where created_at >= ${since} and payload->>'link' = ${`/admin/support/${ticket.id}`} order by id`,
    );
    expect(jobs.rows.some((j) => j.type === "notifications.dispatch" && JSON.stringify(j.payload.recipients).includes(INBOX))).toBe(true);
  });

  it("adds a staff-only note when the number used belongs to a listed member, and is urgent once money was paid", async () => {
    const m = await listMember({ name: "Suresh Babu" });
    await service.setStaffVerificationListed(admin, m.id, false);
    const { code } = await service.submitFraudReport(report({ suspect: m.phone, paidMoney: "yes", name: "Anil", phone: phone(), consentToContact: "on" }), null, { ipHash: ip(), user: null });
    const ticket = await ticketByCode(code!);
    expect(ticket.priority).toBe("urgent");
    expect(ticket.requesterName).toBe("Anil");
    expect(ticket.subject).toBe(`Fake job report: ${m.phone}`);
    const messages = await messagesOf(ticket.id);
    expect(messages.map((x) => [x.authorType, x.isInternal])).toEqual([
      ["requester", false],
      ["system", true],
    ]);
    expect(messages[1]!.body).toContain("belongs to Suresh Babu (Recruitment coordinator)");
    expect(messages[1]!.body).toContain("does not confirm");
  });

  it("links a signed-in reporter's account", async () => {
    const worker = await createUser({ displayName: "Signed in worker" });
    const { code } = await service.submitFraudReport(report({ kind: "fake_staff" }), null, { ipHash: ip(), user: worker });
    const ticket = await ticketByCode(code!);
    expect(ticket).toMatchObject({ requesterUserId: worker.id, requesterName: "Signed in worker", requesterEmail: worker.email });
  });

  it("refuses other file types and files over 4 MB, and stores nothing", async () => {
    const suspect = `files-${randomUUID().slice(0, 8)}`;
    await expect(
      service.submitFraudReport(report({ suspect }), { data: new TextEncoder().encode("hello"), name: "a.txt", type: "text/plain" }, { ipHash: ip(), user: null }),
    ).rejects.toMatchObject({ code: "invalid_file" });
    await expect(service.submitFraudReport(report({ suspect }), { data: new Uint8Array(4 * 1024 * 1024 + 1), name: "big.png", type: "image/png" }, { ipHash: ip(), user: null })).rejects.toMatchObject({
      code: "invalid_file",
    });
    expect(await db.select().from(s.supportTickets).where(eq(s.supportTickets.subject, `Fake job report: ${suspect}`))).toEqual([]);
  });

  it("drops honeypot submissions silently", async () => {
    const suspect = `honeypot-${randomUUID().slice(0, 8)}`;
    expect(await service.submitFraudReport(report({ suspect, website: "https://spam.example" }), null, { ipHash: ip(), user: null })).toEqual({ code: null });
    expect(await db.select().from(s.supportTickets).where(eq(s.supportTickets.subject, `Fake job report: ${suspect}`))).toEqual([]);
  });

  it("rate-limits reports per network", async () => {
    const hash = ip();
    for (let i = 0; i < 3; i += 1) await service.submitFraudReport(report({}), null, { ipHash: hash, user: null });
    await expect(service.submitFraudReport(report({}), null, { ipHash: hash, user: null })).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("purges closed reports past the keep period once, and keeps open ones", async () => {
    const data = await png();
    const old = await service.submitFraudReport(report({ name: "Old reporter", email: email(), consentToContact: "on" }), { data, name: "old.png", type: "image/png" }, { ipHash: ip(), user: null });
    const open = await service.submitFraudReport(report({ name: "Open reporter", email: email(), consentToContact: "on" }), null, { ipHash: ip(), user: null });
    const oldTicket = await ticketByCode(old.code!);
    const longAgo = new Date(Date.now() - 400 * 86_400_000);
    await db.update(s.supportTickets).set({ status: "closed", closedAt: longAgo, resolvedAt: longAgo }).where(eq(s.supportTickets.id, oldTicket.id));
    const openTicket = await ticketByCode(open.code!);
    await db.update(s.supportTickets).set({ createdAt: longAgo }).where(eq(s.supportTickets.id, openTicket.id));

    const first = await service.purgeClosedFraudReports();
    expect(first.keepDays).toBe(365);
    expect(first.tickets).toBeGreaterThanOrEqual(1);
    expect(first.files).toBeGreaterThanOrEqual(1);
    expect(await ticketByCode(old.code!)).toMatchObject({ requesterName: null, requesterEmail: null, requesterPhone: null, ipHash: null, status: "closed" });
    const [requesterMessage] = await messagesOf(oldTicket.id);
    expect(requesterMessage!.authorName).toBeNull();
    const [file] = await db.select().from(s.files).where(eq(s.files.id, requesterMessage!.attachmentFileIds[0]!));
    expect(file!.deletedAt).not.toBeNull();
    expect((await ticketByCode(open.code!)).requesterName).toBe("Open reporter");

    await service.purgeClosedFraudReports();
    const purged = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, oldTicket.id), eq(s.auditLogs.action, "fraud_report.purged")));
    expect(purged).toHaveLength(1);
  });

  it("keeps a report that staff reopen while the purge runs", async () => {
    const { changeTicketStatus } = await import("@/modules/operations/support");
    const reported = await service.submitFraudReport(report({ name: "Reopened reporter", email: email(), consentToContact: "on" }), { data: await png(), name: "kept.png", type: "image/png" }, { ipHash: ip(), user: null });
    const ticket = await ticketByCode(reported.code!);
    const longAgo = new Date(Date.now() - 400 * 86_400_000);
    await db.update(s.supportTickets).set({ status: "closed", closedAt: longAgo, resolvedAt: longAgo }).where(eq(s.supportTickets.id, ticket.id));

    // Reopened on the support desk after the due reports were selected, before the first one is cleared.
    const original = db.transaction.bind(db);
    const spy = vi.spyOn(db, "transaction").mockImplementationOnce(async (run, config) => {
      await changeTicketStatus(admin, ticket.id, "pending_staff");
      return original(run, config);
    });
    try {
      await service.purgeClosedFraudReports();
    } finally {
      spy.mockRestore();
    }

    expect(await ticketByCode(reported.code!)).toMatchObject({ status: "pending_staff", closedAt: null, requesterName: "Reopened reporter", requesterEmail: expect.any(String) });
    const [requesterMessage] = await messagesOf(ticket.id);
    expect(requesterMessage!.authorName).toBe("Reopened reporter");
    const [file] = await db.select().from(s.files).where(eq(s.files.id, requesterMessage!.attachmentFileIds[0]!));
    expect(file!.deletedAt).toBeNull();
    expect(await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, ticket.id), eq(s.auditLogs.action, "fraud_report.purged")))).toEqual([]);
  });

  it("removes a member with their contacts", async () => {
    const m = await listMember();
    await service.removeStaffVerification(admin, m.id);
    expect(await queries.getStaffVerification(admin, m.id)).toBeNull();
    expect(await db.select().from(s.staffVerificationIdentifiers).where(eq(s.staffVerificationIdentifiers.verificationId, m.id))).toEqual([]);
    expect(await service.checkStaffIdentifier(m.staffId, { ipHash: ip() })).toEqual({ status: "not_found" });
    await expect(service.removeStaffVerification(admin, m.id)).rejects.toMatchObject({ code: "not_found" });
  });
});
