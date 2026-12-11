/**
 * Integration tests for the offer letter checker against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_offer_check
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_offer_check npx vitest run --project integration src/modules/offer-check
 *   node scripts/test-db.mjs vsg_test_offer_check --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("offer letter checker (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, asc, eq, inArray, sql } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { getFeatureFlagRow, setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createUser, staffContext } = await import("@/modules/organizations/testing");
  const service = await import("./service");
  const queries = await import("./queries");
  const { OFFER_CHECK_REMOVED_TEXT } = await import("@/modules/operations/offer-check-tickets");
  const { offerRatesFormSchema, sendOfferCheckSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;

  const INBOX = "offer-check-inbox@vsg-test.invalid";
  const KEYS = ["notifications.business_inbox_email", "offer_check.exchange_rates", "offer_check.keep_days"] as const;
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  let savedFlag: typeof s.featureFlags.$inferSelect | null = null;
  let admin: StaffContext;
  let viewer: StaffContext;

  const ip = () => `test-${randomUUID()}`;
  const phone = () => `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const ANSWERS = { items: { employer_name: "clear", air_ticket: "missing", overtime: "unclear" }, flags: { fee_demanded: "yes" } };
  const input = (fields: Record<string, unknown> = {}) => sendOfferCheckSchema.parse({ answers: ANSWERS, consentToContact: "true", locale: "te", phone: phone(), ...fields });
  const ticketByCode = async (code: string) => (await db.select().from(s.supportTickets).where(eq(s.supportTickets.code, code)))[0]!;
  const messagesOf = (ticketId: string) => db.select().from(s.ticketMessages).where(eq(s.ticketMessages.ticketId, ticketId)).orderBy(asc(s.ticketMessages.createdAt));
  const auditsOf = (entityId: string, action: string) => db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, entityId), eq(s.auditLogs.action, action)));

  beforeAll(async () => {
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, [...KEYS]));
    savedFlag = await getFeatureFlagRow("site.offer_check");
    await setSetting("notifications.business_inbox_email", INBOX, null);
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, ["offer_check.exchange_rates", "offer_check.keep_days"]));
    await setFeatureFlag("site.offer_check", true, null);
    admin = staffContext(await createUser({ isStaff: true, displayName: "Offer check admin" }));
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Offer check viewer" }), ["settings.view"]);
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, [...KEYS]));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await db.delete(s.featureFlags).where(eq(s.featureFlags.key, "site.offer_check"));
    if (savedFlag) await db.insert(s.featureFlags).values(savedFlag);
    await pool.end();
  });

  // ---------------------------------------------------------------- sending

  it("files a guest check as a high-priority offer_check ticket and copies the business inbox", async () => {
    const since = new Date();
    const hash = ip();
    const sent = input({ name: "Ravi", employerName: "Gulf Steel LLC", comment: "They said the visa is free." });
    const result = await service.sendOfferCheckToOffice(sent, { ipHash: hash, user: null });
    expect(result).toEqual({ code: expect.stringMatching(/^VSG-TKT-\d+$/), signedIn: false });
    const ticket = await ticketByCode(result.code!);
    expect(ticket).toMatchObject({
      category: "offer_check",
      portal: "public",
      channel: "web",
      priority: "high",
      requesterUserId: null,
      requesterName: "Ravi",
      requesterEmail: null,
      requesterPhone: sent.phone,
      ipHash: hash,
      locale: "te",
      subject: "Offer letter check: 1 red flag, 1 of 19 written clearly",
    });
    expect(ticket.requesterPhone).toMatch(/^\+91\d{10}$/);
    const messages = await messagesOf(ticket.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ authorType: "requester", isInternal: false });
    expect(messages[0]!.body).toContain("Employer named in the offer: Gulf Steel LLC");
    expect(messages[0]!.body).toContain("Worker's note:\nThey said the visa is free.");
    expect(messages[0]!.body).not.toContain(sent.phone!);

    const [created] = await auditsOf(ticket.id, "ticket.created");
    expect(created!.metadata).toMatchObject({ offerCheck: true, guest: true, priority: "high", category: "offer_check" });
    expect(JSON.stringify(created!.metadata)).not.toMatch(/\+91|fee_demanded|air_ticket/);

    const jobs = await db.execute<{ type: string; payload: Record<string, unknown> }>(
      sql`select type, payload from background_jobs where created_at >= ${since} and payload->>'link' = ${`/admin/support/${ticket.id}`} order by id`,
    );
    expect(jobs.rows.some((j) => j.type === "notifications.dispatch" && JSON.stringify(j.payload.recipients).includes(INBOX))).toBe(true);
  });

  it("assesses again on the server: a tampered verdict or priority is ignored", async () => {
    const tampered = { ...input({ answers: { items: { food: "missing" }, flags: { sign_today: "yes" } } }), verdict: "all_written", priority: "urgent" } as unknown as Parameters<typeof service.sendOfferCheckToOffice>[0];
    const { code } = await service.sendOfferCheckToOffice(tampered, { ipHash: ip(), user: null });
    const ticket = await ticketByCode(code!);
    expect(ticket.priority).toBe("normal");
    expect(ticket.subject).toBe("Offer letter check: 1 red flag, 0 of 19 written clearly");
  });

  it("adds the take-home amount with the current rate", async () => {
    await service.saveOfferCheckRates(admin, offerRatesFormSchema.parse({ AED: "22.75" }));
    const { code } = await service.sendOfferCheckToOffice(input({ salaryAmount: "1600.00", salaryCurrency: "AED" }), { ipHash: ip(), user: null });
    const [message] = await messagesOf((await ticketByCode(code!)).id);
    expect(message!.body).toMatch(/Monthly take-home typed by the worker: AED\s?1,600\.00 \(about ₹36,400\.00 at 1 AED = ₹22\.75/);
  });

  it("links a signed-in worker's account, and calls the phone they typed rather than the account phone", async () => {
    const worker = { ...(await createUser({ displayName: "Signed in worker" })), phone: phone() };
    const typed = phone();
    const result = await service.sendOfferCheckToOffice(input({ phone: typed }), { ipHash: ip(), user: worker });
    expect(result.signedIn).toBe(true);
    const ticket = await ticketByCode(result.code!);
    expect(ticket).toMatchObject({ requesterUserId: worker.id, requesterName: "Signed in worker", requesterEmail: worker.email, requesterPhone: typed });
    const [message] = await messagesOf(ticket.id);
    expect(message!.body).toContain("asked for a call on the phone number given");
  });

  it("keeps the account phone for a signed-in worker who types none", async () => {
    const worker = { ...(await createUser({ displayName: "Account phone worker" })), phone: phone() };
    const result = await service.sendOfferCheckToOffice(input({ phone: undefined }), { ipHash: ip(), user: worker });
    const ticket = await ticketByCode(result.code!);
    expect(ticket.requesterPhone).toBe(worker.phone);
    expect((await messagesOf(ticket.id))[0]!.body).toContain("Signed-in account (reply on the support request)");
  });

  it("drops honeypot submissions silently", async () => {
    const before = await db.select({ n: sql<number>`count(*)::int` }).from(s.supportTickets).where(eq(s.supportTickets.category, "offer_check"));
    expect(await service.sendOfferCheckToOffice(input({ website: "https://spam.example" }), { ipHash: ip(), user: null })).toEqual({ code: null, signedIn: false });
    const after = await db.select({ n: sql<number>`count(*)::int` }).from(s.supportTickets).where(eq(s.supportTickets.category, "offer_check"));
    expect(after[0]!.n).toBe(before[0]!.n);
  });

  it("refuses without consent, and a guest without a phone, storing nothing", async () => {
    const hash = ip();
    await expect(service.sendOfferCheckToOffice({ ...input(), consentToContact: false }, { ipHash: hash, user: null })).rejects.toMatchObject({ fieldErrors: { consentToContact: [expect.any(String)] } });
    await expect(service.sendOfferCheckToOffice({ ...input(), phone: undefined }, { ipHash: hash, user: null })).rejects.toMatchObject({ code: "phone_required" });
    expect(await db.select().from(s.supportTickets).where(eq(s.supportTickets.ipHash, hash))).toEqual([]);
  });

  it("rate-limits sends per network and logs it", async () => {
    const hash = ip();
    for (let i = 0; i < 3; i += 1) await service.sendOfferCheckToOffice(input(), { ipHash: hash, user: null });
    await expect(service.sendOfferCheckToOffice(input(), { ipHash: hash, user: null })).rejects.toMatchObject({ code: "rate_limited" });
    const events = await db.execute<{ n: number }>(sql`select count(*)::int as n from security_events where type = 'form_rate_limited' and metadata->>'ipHash' = ${hash}`);
    expect(events.rows[0]?.n).toBe(1);
  });

  it("is off with the switch", async () => {
    await setFeatureFlag("site.offer_check", false, null);
    try {
      await expect(service.sendOfferCheckToOffice(input(), { ipHash: ip(), user: null })).rejects.toMatchObject({ code: "feature_off" });
    } finally {
      await setFeatureFlag("site.offer_check", true, null);
    }
  });

  // ---------------------------------------------------------------- settings

  it("saves rates with settings.manage only; only a changed currency gets a new date; blank removes", async () => {
    await expect(service.saveOfferCheckRates(viewer, offerRatesFormSchema.parse({ AED: "23" }))).rejects.toMatchObject({ code: "forbidden" });
    const first = new Date("2026-12-01T10:00:00.000Z");
    const second = new Date("2026-12-09T10:00:00.000Z");
    expect(await service.saveOfferCheckRates(admin, offerRatesFormSchema.parse({ AED: "22.75", SAR: "22.1" }), first)).toEqual({ changed: ["SAR"] });
    expect(await service.saveOfferCheckRates(admin, offerRatesFormSchema.parse({ AED: "22.80", SAR: "22.1000" }), second)).toEqual({ changed: ["AED"] });
    const view = await queries.offerCheckAdminView(admin, second);
    expect(view.rates.find((r) => r.currency === "AED")).toMatchObject({ rateE4: 228_000, setAt: second.toISOString() });
    expect(view.rates.find((r) => r.currency === "SAR")).toMatchObject({ rateE4: 221_000, setAt: first.toISOString() });
    expect(view.rates.find((r) => r.currency === "QAR")).toMatchObject({ rateE4: null, setAt: null });

    expect(await service.saveOfferCheckRates(admin, offerRatesFormSchema.parse({ AED: "22.80" }), second)).toEqual({ changed: ["SAR"] });
    const [row] = await db.select().from(s.platformSettings).where(eq(s.platformSettings.key, "offer_check.exchange_rates"));
    expect(row!.value).toEqual({ AED: { rateE4: 228_000, setAt: second.toISOString() } });
    const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, "offer_check.exchange_rates"), eq(s.auditLogs.action, "settings.updated"))).orderBy(asc(s.auditLogs.occurredAt));
    expect(audits.at(-1)!.metadata).toMatchObject({ group: "Offer checker", from: { AED: 228_000, SAR: 221_000 }, to: { AED: 228_000 }, changed: ["SAR"] });
    expect(await service.saveOfferCheckRates(admin, offerRatesFormSchema.parse({ AED: "22.80" }), second)).toEqual({ changed: [] });
  });

  it("saves the keep period with settings.manage only, and audits it", async () => {
    await expect(service.saveOfferCheckKeepDays(viewer, 90)).rejects.toMatchObject({ code: "forbidden" });
    await service.saveOfferCheckKeepDays(admin, 90);
    expect((await queries.offerCheckAdminView(admin)).keepDays).toBe(90);
    const [audit] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, "offer_check.keep_days"), eq(s.auditLogs.action, "settings.updated")));
    expect(audit!.metadata).toMatchObject({ from: 180, to: 90 });
    await service.saveOfferCheckKeepDays(admin, 180);
  });

  it("counts open checks for support.view only", async () => {
    expect(await queries.countOpenOfferChecks(viewer)).toBeNull();
    expect(await queries.countOpenOfferChecks(admin)).toBeGreaterThan(0);
    await expect(queries.offerCheckAdminView(staffContext(await createUser({ isStaff: true }), ["support.view"]))).rejects.toMatchObject({ code: "forbidden" });
  });

  // ---------------------------------------------------------------- retention

  it("clears closed checks past the keep period once, and keeps open and recently closed ones", async () => {
    const send = async (name: string) => (await service.sendOfferCheckToOffice(input({ name, comment: `Note from ${name}` }), { ipHash: ip(), user: null })).code!;
    const [oldCode, openCode, recentCode] = [await send("Old worker"), await send("Open worker"), await send("Recent worker")];
    const longAgo = new Date(Date.now() - 200 * 86_400_000);
    const lately = new Date(Date.now() - 10 * 86_400_000);
    const old = await ticketByCode(oldCode);
    await db.update(s.supportTickets).set({ status: "closed", closedAt: longAgo, resolvedAt: longAgo }).where(eq(s.supportTickets.id, old.id));
    await db.insert(s.ticketMessages).values({ ticketId: old.id, authorType: "staff", authorName: "Support", body: "We called the worker.", isInternal: false });
    await db.update(s.supportTickets).set({ createdAt: longAgo }).where(eq(s.supportTickets.code, openCode));
    await db.update(s.supportTickets).set({ status: "resolved", resolvedAt: lately }).where(eq(s.supportTickets.code, recentCode));

    const first = await service.purgeClosedOfferChecks();
    expect(first.keepDays).toBe(180);
    expect(first.tickets).toBeGreaterThanOrEqual(1);
    expect(await ticketByCode(oldCode)).toMatchObject({ requesterName: null, requesterEmail: null, requesterPhone: null, ipHash: null, status: "closed", subject: old.subject, code: oldCode });
    const messages = await messagesOf(old.id);
    expect(messages.map((m) => [m.authorType, m.authorName, m.body])).toEqual([
      ["requester", null, OFFER_CHECK_REMOVED_TEXT],
      ["staff", "Support", "We called the worker."],
    ]);
    expect((await ticketByCode(openCode)).requesterName).toBe("Open worker");
    expect((await ticketByCode(recentCode)).requesterName).toBe("Recent worker");

    await service.purgeClosedOfferChecks();
    expect(await auditsOf(old.id, "offer_check.purged")).toHaveLength(1);
  });

  it("keeps a check that staff reopen while the purge runs", async () => {
    const { changeTicketStatus } = await import("@/modules/operations/support");
    const { code } = await service.sendOfferCheckToOffice(input({ name: "Reopened worker" }), { ipHash: ip(), user: null });
    const ticket = await ticketByCode(code!);
    const longAgo = new Date(Date.now() - 200 * 86_400_000);
    await db.update(s.supportTickets).set({ status: "closed", closedAt: longAgo, resolvedAt: longAgo }).where(eq(s.supportTickets.id, ticket.id));

    // Reopened on the support desk after the due checks were selected, before the first one is cleared.
    const original = db.transaction.bind(db);
    const spy = vi.spyOn(db, "transaction").mockImplementationOnce(async (run, config) => {
      await changeTicketStatus(admin, ticket.id, "pending_staff");
      return original(run, config);
    });
    try {
      await service.purgeClosedOfferChecks();
    } finally {
      spy.mockRestore();
    }

    expect(await ticketByCode(code!)).toMatchObject({ status: "pending_staff", requesterName: "Reopened worker", requesterPhone: expect.any(String) });
    expect((await messagesOf(ticket.id))[0]!.body).not.toBe(OFFER_CHECK_REMOVED_TEXT);
    expect(await auditsOf(ticket.id, "offer_check.purged")).toEqual([]);
  });
});
