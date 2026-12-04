/**
 * Family contacts of workers abroad (adds, safe check-in messages, sending, the family page, reports to the help
 * queue, stop and retention) against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_family
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_family npx vitest run --project integration src/modules/family-contacts
 *   node scripts/test-db.mjs vsg_test_family --drop
 * (Throwaway databases named vsg_t_*, vsg_test_* or vsg_r_* — never the main one.)
 */
import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /\/vsg_(?:t|test|r)_[a-z0-9_]+(\?|$)/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("family contacts (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_t_* or vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq, inArray } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { signToken } = await import("@/lib/signed-token");
  const service = await import("./service");
  const queries = await import("./queries");
  const { familyContactInputSchema } = await import("./schemas");
  const { FAMILY_CONSENT_VERSION } = await import("./rules");
  const { issueFamilyLink, readFamilyToken } = await import("./tokens");
  const { createTestUser, staffContext } = await import("@/modules/candidates/test-fixtures");

  type FeatureKey = import("@/config/features").FeatureKey;
  type ContactInsert = typeof s.workerFamilyContacts.$inferInsert;

  const RUN = randomUUID().slice(0, 6).toUpperCase();
  const DAY = 86_400_000;
  let seq = 0;

  async function setFlag(key: FeatureKey, on: boolean) {
    await db.insert(s.featureFlags).values({ key, enabled: on, name: key, category: "Recruitment" }).onConflictDoUpdate({ target: s.featureFlags.key, set: { enabled: on } });
  }

  beforeAll(async () => {
    await db
      .insert(s.countries)
      .values([
        { code: "QA", name: "Qatar", isDestination: true },
        { code: "AE", name: "United Arab Emirates", isDestination: true },
      ])
      .onConflictDoNothing();
    for (const key of ["ops.worker_checkins", "ops.family_contacts", "ops.help_requests"] as const) await setFlag(key, true);
    await setFlag("notifications.sms", false);
  });

  afterAll(async () => {
    await pool.end();
  });

  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const ip = () => `ip-${randomUUID()}`;
  const checkinCode = () => randomBytes(6).toString("hex").toUpperCase();

  async function cv(overrides: Partial<typeof s.cvSubmissions.$inferInsert> = {}) {
    seq += 1;
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-F${RUN}${String(seq).padStart(3, "0")}`,
        name: "K. Ravi Kumar",
        phone: phone(),
        tradeLabel: "TIG welder",
        preferredCountryCode: "QA",
        consentToContact: true,
        status: "departed",
        statusChangedAt: new Date(),
        ...overrides,
      })
      .returning();
    return row!;
  }

  let dayMark = 0;
  async function checkin(cvSubmissionId: string, overrides: Partial<typeof s.workerCheckins.$inferInsert> = {}) {
    dayMark += 1;
    const [row] = await db
      .insert(s.workerCheckins)
      .values({ cvSubmissionId, dayMark, code: checkinCode(), status: "due", ...overrides })
      .returning();
    return row!;
  }

  const answered = (at: Date, reachedSafely = true) => ({ status: "answered" as const, answeredAt: at, reachedSafely, paidOnTime: true, treatedWell: true });

  function input(overrides: Record<string, unknown> = {}) {
    return familyContactInputSchema.parse({ name: "Lakshmi", relation: "mother", phone: phone(), consent: "true", ...overrides });
  }

  /** A contact row written directly (for stages at which the service would refuse an add). */
  async function contactRow(cvSubmissionId: string, overrides: Partial<ContactInsert> = {}) {
    const [row] = await db
      .insert(s.workerFamilyContacts)
      .values({ cvSubmissionId, slot: 1, name: "Lakshmi", relation: "mother", phone: phone(), consentVersion: FAMILY_CONSENT_VERSION, consentSource: "staff", ...overrides })
      .returning();
    return row!;
  }

  const messagesOf = (contactId: string) => db.select().from(s.workerFamilyMessages).where(eq(s.workerFamilyMessages.contactId, contactId));
  const contactById = async (id: string) => (await db.select().from(s.workerFamilyContacts).where(eq(s.workerFamilyContacts.id, id)))[0];
  const jobsByDedupe = (key: string) => db.select().from(s.backgroundJobs).where(eq(s.backgroundJobs.dedupeKey, key));

  // -------------------------------------------------------------------------

  it("lets staff add a contact with the worker's consent and queues the welcome on WhatsApp", async () => {
    const ctx = await staffContext("candidates.manage");
    const c = await cv();
    const data = input();
    const added = await service.addFamilyContact(data, { source: "staff", ctx, cvSubmissionId: c.id });
    expect(added).toMatchObject({ cvSubmissionId: c.id, route: "staff_whatsapp" });

    const row = await contactById(added.id);
    expect(row).toMatchObject({ slot: 1, name: "Lakshmi", phone: data.phone, consentVersion: FAMILY_CONSENT_VERSION, consentSource: "staff", addedByUserId: ctx.user.id, messagesStoppedAt: null });
    const messages = await messagesOf(added.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ id: added.messageId, kind: "welcome", route: "staff_whatsapp", status: "to_send", sentAt: null });

    const [log] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, added.id), eq(s.auditLogs.action, "family_contact.added")));
    expect(log).toMatchObject({ actorType: "staff", actorUserId: ctx.user.id });
    expect(log!.metadata).toMatchObject({ cvSubmissionId: c.id, source: "staff", consentVersion: FAMILY_CONSENT_VERSION, relation: "mother", channel: "whatsapp", language: "en" });
    const stored = JSON.stringify(log!.metadata);
    expect(stored).not.toContain("Lakshmi");
    expect(stored).not.toContain(data.phone.slice(3));
  });

  it("refuses a third contact, a repeated number, the worker's own number, early stages, other staff and the switch off", async () => {
    const ctx = await staffContext("candidates.manage");
    const c = await cv({ status: "visa" });
    const first = input();
    await service.addFamilyContact(first, { source: "staff", ctx, cvSubmissionId: c.id });
    await expect(service.addFamilyContact(input({ phone: first.phone, name: "Someone" }), { source: "staff", ctx, cvSubmissionId: c.id })).rejects.toMatchObject({ code: "duplicate", message: "errors.duplicate" });
    await expect(service.addFamilyContact(input({ phone: c.phone }), { source: "staff", ctx, cvSubmissionId: c.id })).rejects.toMatchObject({ code: "own_number", message: "errors.ownNumber" });
    await service.addFamilyContact(input({ relation: "wife" }), { source: "staff", ctx, cvSubmissionId: c.id });
    await expect(service.addFamilyContact(input(), { source: "staff", ctx, cvSubmissionId: c.id })).rejects.toMatchObject({ code: "full", message: "errors.full" });
    expect(await queries.listOwnFamilyContacts([c.id])).toHaveLength(2);

    const early = await cv({ status: "received" });
    await expect(service.addFamilyContact(input(), { source: "staff", ctx, cvSubmissionId: early.id })).rejects.toMatchObject({ code: "not_travelling", message: "errors.notTravelling" });

    const viewer = await staffContext("candidates.view");
    await expect(service.addFamilyContact(input(), { source: "staff", ctx: viewer, cvSubmissionId: (await cv()).id })).rejects.toMatchObject({ code: "forbidden" });

    await setFlag("ops.family_contacts", false);
    try {
      await expect(service.addFamilyContact(input(), { source: "staff", ctx, cvSubmissionId: (await cv()).id })).rejects.toMatchObject({ code: "feature_off", message: "errors.off" });
    } finally {
      await setFlag("ops.family_contacts", true);
    }
  });

  it("gives the last free slot to one of two adds sent at the same moment", async () => {
    const ctx = await staffContext("candidates.manage");
    const c = await cv();
    await service.addFamilyContact(input(), { source: "staff", ctx, cvSubmissionId: c.id });
    const results = await Promise.allSettled([
      service.addFamilyContact(input({ relation: "wife" }), { source: "staff", ctx, cvSubmissionId: c.id }),
      service.addFamilyContact(input({ relation: "brother" }), { source: "staff", ctx, cvSubmissionId: c.id }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ code: "full" });
    const slots = (await queries.listOwnFamilyContacts([c.id])).map((r) => r.slot).sort();
    expect(slots).toEqual([1, 2]);
  });

  it("lets a worker with a verified number manage the contacts of their own travelling CV only", async () => {
    const user = await createTestUser({ name: "Ravi" });
    const mine = await cv({ status: "ticket" });
    const owner = { id: user.id, phone: mine.phone, phoneVerifiedAt: new Date() };

    expect((await queries.findTravellingCvs(owner)).map((r) => r.id)).toEqual([mine.id]);
    expect(await queries.findTravellingCvs({ phone: mine.phone, phoneVerifiedAt: null })).toEqual([]);
    await expect(service.addFamilyContact(input(), { source: "talent_portal", user: { ...owner, phoneVerifiedAt: null } })).rejects.toMatchObject({ code: "phone_not_verified" });

    const added = await service.addFamilyContact(input({ language: "te" }), { source: "talent_portal", user: owner });
    expect(added.cvSubmissionId).toBe(mine.id);
    expect(await contactById(added.id)).toMatchObject({ consentSource: "talent_portal", addedByUserId: user.id, language: "te" });

    const other = await contactRow((await cv()).id);
    await expect(service.removeFamilyContact(other.id, { source: "talent_portal", user: owner })).rejects.toMatchObject({ code: "not_found" });
    expect(await contactById(other.id)).toBeDefined();

    await service.removeFamilyContact(added.id, { source: "talent_portal", user: owner });
    expect(await contactById(added.id)).toBeUndefined();
    expect(await messagesOf(added.id)).toHaveLength(0);
    const [log] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, added.id), eq(s.auditLogs.action, "family_contact.removed")));
    expect(log!.metadata).toMatchObject({ by: "talent_portal", reason: "removed" });
  });

  it("limits the check-in page to the CV of its code", async () => {
    const mine = await cv();
    const { code } = await checkin(mine.id);
    const actor = { source: "checkin_page" as const, code, ipHash: ip() };
    const added = await service.addFamilyContact(input(), actor);
    expect(added.cvSubmissionId).toBe(mine.id);
    expect(await contactById(added.id)).toMatchObject({ consentSource: "checkin_page", addedByUserId: null });

    const family = await queries.getCheckinFamily(code);
    expect(family?.contacts).toHaveLength(1);
    expect(family?.contacts[0]!.phoneMasked).not.toContain((await contactById(added.id))!.phone.slice(-6));

    const other = await contactRow((await cv()).id);
    await expect(service.removeFamilyContact(other.id, actor)).rejects.toMatchObject({ code: "not_found" });
    await expect(service.addFamilyContact(input(), { ...actor, code: "ZZZZZZZZZZZZ" })).rejects.toMatchObject({ code: "not_found", message: "errors.linkInvalid" });
    await service.removeFamilyContact(added.id, actor);
    expect(await contactById(added.id)).toBeUndefined();
  });

  it("makes one safe check-in message per active contact, and only for recent safe answers", async () => {
    const now = new Date();
    const c = await cv();
    const active = await contactRow(c.id, { slot: 1 });
    const stopped = await contactRow(c.id, { slot: 2, relation: "wife", messagesStoppedAt: new Date() });
    const safe = await checkin(c.id, answered(new Date(now.getTime() - 3_600_000)));

    await service.syncSafeCheckinMessages(now);
    const messages = (await messagesOf(active.id)).filter((m) => m.kind === "checkin_safe");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ checkinId: safe.id, route: "staff_whatsapp", status: "to_send" });
    expect(await messagesOf(stopped.id)).toHaveLength(0);

    await service.syncSafeCheckinMessages(now);
    expect((await messagesOf(active.id)).filter((m) => m.kind === "checkin_safe")).toHaveLength(1);

    const quiet = await cv();
    const quietContact = await contactRow(quiet.id);
    await checkin(quiet.id, answered(new Date(now.getTime() - 3_600_000), false));
    await checkin(quiet.id, answered(new Date(now.getTime() - 4 * DAY)));
    await service.syncSafeCheckinMessages(now);
    expect(await messagesOf(quietContact.id)).toHaveLength(0);
  });

  it("cancels an unsent older safe message when a newer one arrives, and makes none while switched off", async () => {
    const now = new Date();
    const c = await cv();
    const contact = await contactRow(c.id);
    const older = await checkin(c.id, answered(new Date(now.getTime() - 2 * DAY)));
    await service.syncSafeCheckinMessages(now);
    const newer = await checkin(c.id, answered(new Date(now.getTime() - 3_600_000)));
    await service.syncSafeCheckinMessages(now);

    const byCheckin = new Map((await messagesOf(contact.id)).map((m) => [m.checkinId, m.status]));
    expect(byCheckin.get(older.id)).toBe("cancelled");
    expect(byCheckin.get(newer.id)).toBe("to_send");

    const off = await cv();
    const offContact = await contactRow(off.id);
    await checkin(off.id, answered(new Date(now.getTime() - 3_600_000)));
    await setFlag("ops.family_contacts", false);
    try {
      expect(await service.syncSafeCheckinMessages(now)).toBe(0);
    } finally {
      await setFlag("ops.family_contacts", true);
    }
    expect(await messagesOf(offContact.id)).toHaveLength(0);
  });

  it("never sends safe news the worker has since contradicted", async () => {
    const ctx = await staffContext("candidates.manage");
    const now = new Date();
    const safeMessage = async (contactId: string) => (await messagesOf(contactId)).find((m) => m.kind === "checkin_safe");

    // The worker answers "yes", then changes the answer to "no" before staff send the message.
    const changed = await cv();
    const changedContact = await contactRow(changed.id);
    const answer = await checkin(changed.id, answered(new Date(now.getTime() - 2 * 3_600_000)));
    await service.syncSafeCheckinMessages(now);
    const waiting = await safeMessage(changedContact.id);
    expect(waiting).toMatchObject({ checkinId: answer.id, status: "to_send" });
    await db.update(s.workerCheckins).set({ reachedSafely: false, status: "needs_help", answeredAt: new Date(now.getTime() - 3_600_000) }).where(eq(s.workerCheckins.id, answer.id));
    await expect(service.sendFamilyMessage(ctx, waiting!.id)).rejects.toMatchObject({ code: "invalid_state" });
    expect((await safeMessage(changedContact.id))!.status).toBe("cancelled");
    expect((await queries.listFamilyMessages(ctx, "to_send")).map((m) => m.id)).not.toContain(waiting!.id);

    // A newer check-in says "no": the sync cancels the waiting "yes" and makes nothing for the "no".
    const later = await cv();
    const laterContact = await contactRow(later.id);
    const older = await checkin(later.id, answered(new Date(now.getTime() - 2 * 3_600_000)));
    await service.syncSafeCheckinMessages(now);
    await checkin(later.id, answered(new Date(now.getTime() - 3_600_000), false));
    await service.syncSafeCheckinMessages(now);
    const laterMessages = await messagesOf(laterContact.id);
    expect(laterMessages).toHaveLength(1);
    expect(laterMessages[0]).toMatchObject({ checkinId: older.id, status: "cancelled" });

    // Both answered before the sync ran: the contradicted "yes" never becomes a message.
    const both = await cv();
    const bothContact = await contactRow(both.id);
    await checkin(both.id, answered(new Date(now.getTime() - 2 * 3_600_000)));
    await checkin(both.id, answered(new Date(now.getTime() - 3_600_000), false));
    await service.syncSafeCheckinMessages(now);
    expect(await messagesOf(bothContact.id)).toHaveLength(0);

    // Already sent: "Send again" is refused once the worker says they are not safe, and the row stays sent.
    const sentCv = await cv();
    const sentContact = await contactRow(sentCv.id);
    const sentAnswer = await checkin(sentCv.id, answered(new Date(now.getTime() - 2 * 3_600_000)));
    await service.syncSafeCheckinMessages(now);
    const sent = await safeMessage(sentContact.id);
    await service.sendFamilyMessage(ctx, sent!.id);
    const [sentItem] = (await queries.listFamilyMessages(ctx, "sent")).filter((m) => m.id === sent!.id);
    expect(sentItem).toMatchObject({ checkinStillSafe: true, contact: { messagesStoppedAt: null } });
    await db.update(s.workerCheckins).set({ reachedSafely: false, status: "needs_help" }).where(eq(s.workerCheckins.id, sentAnswer.id));
    await expect(service.sendFamilyMessage(ctx, sent!.id)).rejects.toMatchObject({ code: "invalid_state" });
    expect((await safeMessage(sentContact.id))!.status).toBe("sent");
    expect((await queries.listFamilyMessages(ctx, "sent")).find((m) => m.id === sent!.id)).toMatchObject({ checkinStillSafe: false });
  });

  it("sends SMS contacts their messages automatically when SMS is on, and through staff when it is off", async () => {
    const ctx = await staffContext("candidates.manage");
    await setFlag("notifications.sms", true);
    try {
      const c = await cv({ name: "B Srinivas Rao" });
      const data = input({ channel: "sms", language: "hi", name: "Sita" });
      const added = await service.addFamilyContact(data, { source: "staff", ctx, cvSubmissionId: c.id });
      expect(added.route).toBe("sms_auto");
      const [welcome] = await messagesOf(added.id);
      expect(welcome).toMatchObject({ kind: "welcome", route: "sms_auto", status: "sent" });
      expect(welcome!.sentAt).toBeInstanceOf(Date);
      const [welcomeJob] = await jobsByDedupe(`notify:family-msg:${welcome!.id}`);
      expect(welcomeJob).toMatchObject({ type: "notifications.dispatch" });
      expect(welcomeJob!.payload).toMatchObject({ event: "family.contact_added", recipients: [{ phone: data.phone, locale: "hi" }], data: { familyName: "Sita", workerFirstName: "Srinivas" } });
      expect(String((welcomeJob!.payload as { link?: string }).link)).toMatch(/^\/family\//);

      const safe = await checkin(c.id, answered(new Date(Date.now() - 3_600_000)));
      await service.syncSafeCheckinMessages();
      const sms = (await messagesOf(added.id)).find((m) => m.checkinId === safe.id);
      expect(sms).toMatchObject({ kind: "checkin_safe", route: "sms_auto", status: "sent" });
      const [job] = await jobsByDedupe(`notify:family-msg:${sms!.id}`);
      expect(job).toMatchObject({ type: "notifications.dispatch" });
      expect(job!.payload).toMatchObject({ event: "family.checkin_safe", recipients: [{ phone: data.phone, locale: "hi" }], data: { familyName: "Sita", workerFirstName: "Srinivas" } });
      expect((job!.payload as { data: { checkinDate: string } }).data.checkinDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    } finally {
      await setFlag("notifications.sms", false);
    }
    const later = await service.addFamilyContact(input({ channel: "sms" }), { source: "staff", ctx, cvSubmissionId: (await cv()).id });
    expect(later.route).toBe("staff_whatsapp");
    expect((await messagesOf(later.id))[0]).toMatchObject({ route: "staff_whatsapp", status: "to_send" });
  });

  it("opens WhatsApp for staff with the family's text and a fresh private link, once marked sent", async () => {
    const ctx = await staffContext("candidates.manage");
    const c = await cv();
    const data = input({ name: "Lakshmi" });
    const added = await service.addFamilyContact(data, { source: "staff", ctx, cvSubmissionId: c.id });

    const href = await service.sendFamilyMessage(ctx, added.messageId);
    const url = new URL(href);
    expect(url.hostname).toBe("wa.me");
    expect(url.pathname).toBe(`/${data.phone.replace(/\D/g, "")}`);
    const text = url.searchParams.get("text") ?? "";
    expect(text).toContain("Lakshmi");
    expect(text).toContain("Ravi");
    const token = decodeURIComponent(/\/family\/(\S+)$/.exec(text)?.[1] ?? "");
    expect(readFamilyToken(token)?.contactId).toBe(added.id);

    const [sent] = await messagesOf(added.id);
    expect(sent).toMatchObject({ status: "sent", sentByUserId: ctx.user.id });
    await service.sendFamilyMessage(ctx, added.messageId, new Date(Date.now() + DAY));
    const [again] = await messagesOf(added.id);
    expect(again!.sentAt!.getTime()).toBe(sent!.sentAt!.getTime());

    const second = await service.addFamilyContact(input({ relation: "father" }), { source: "staff", ctx, cvSubmissionId: c.id });
    await db.update(s.workerFamilyMessages).set({ status: "cancelled" }).where(eq(s.workerFamilyMessages.id, second.messageId));
    await expect(service.sendFamilyMessage(ctx, second.messageId)).rejects.toMatchObject({ code: "invalid_state" });

    await db.update(s.workerFamilyContacts).set({ messagesStoppedAt: new Date() }).where(eq(s.workerFamilyContacts.id, added.id));
    await expect(service.sendFamilyMessage(ctx, added.messageId)).rejects.toMatchObject({ code: "stopped" });
    await expect(service.sendFamilyMessage(ctx, randomUUID())).rejects.toMatchObject({ code: "not_found" });

    const third = await service.addFamilyContact(input(), { source: "staff", ctx, cvSubmissionId: (await cv()).id });
    await setFlag("ops.family_contacts", false);
    try {
      await expect(service.markFamilyMessageDone(ctx, third.messageId)).rejects.toMatchObject({ code: "feature_off" });
      await expect(service.sendFamilyMessage(ctx, third.messageId)).rejects.toMatchObject({ code: "feature_off" });
    } finally {
      await setFlag("ops.family_contacts", true);
    }
    expect((await messagesOf(third.id))[0]).toMatchObject({ status: "to_send", sentAt: null });
    await service.markFamilyMessageDone(ctx, third.messageId);
    expect((await messagesOf(third.id))[0]).toMatchObject({ status: "sent", sentByUserId: ctx.user.id });
    await expect(service.markFamilyMessageDone(ctx, third.messageId)).rejects.toMatchObject({ code: "invalid_state" });
    const viewer = await staffContext("candidates.view");
    await expect(service.sendFamilyMessage(viewer, third.messageId)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("shows the family only the first name, the country and the last safe check-in", async () => {
    const c = await cv({ name: "K. Ravi Kumar", preferredCountryCode: "QA" });
    const contact = await contactRow(c.id, { name: "Lakshmi", language: "te" });
    const lastSafe = new Date(Date.now() - DAY);
    await checkin(c.id, answered(new Date(Date.now() - 10 * DAY)));
    await checkin(c.id, answered(lastSafe));
    await checkin(c.id, answered(new Date(Date.now() - 3_600_000), false));
    const { token } = issueFamilyLink(contact.id, 730);

    const page = await queries.getFamilyPage(token);
    expect(page).toMatchObject({ contactId: contact.id, familyName: "Lakshmi", language: "te", workerFirstName: "Ravi", countryCode: "QA", countryName: "Qatar", departed: true, reportedAt: null });
    expect(page!.lastSafeAt!.getTime()).toBe(lastSafe.getTime());
    const shown = JSON.stringify(page);
    expect(shown).not.toContain(c.phone);
    expect(shown).not.toContain(contact.phone);

    expect(await queries.getFamilyPage(signToken("skill-videos", contact.id, 3600).token)).toBeNull();
    expect(await queries.getFamilyPage(`${token.slice(0, -2)}xx`)).toBeNull();
    await db.delete(s.workerFamilyContacts).where(eq(s.workerFamilyContacts.id, contact.id));
    expect(await queries.getFamilyPage(token)).toBeNull();
  });

  it("puts a family report in the help queue once a day, joining the worker's open request", async () => {
    const c = await cv({ name: "K. Ravi Kumar" });
    const mother = await contactRow(c.id, { slot: 1 });
    const wife = await contactRow(c.id, { slot: 2, relation: "wife" });
    const motherToken = issueFamilyLink(mother.id, 730).token;

    const before = Date.now();
    const first = await service.openFamilyReport(motherToken, { message: "No answer for five days.", locale: "te" }, { ipHash: ip() });
    expect(first.reportedAt).toBeInstanceOf(Date);
    const [request] = await db.select().from(s.helpRequests).where(eq(s.helpRequests.cvSubmissionId, c.id));
    expect(request).toMatchObject({ source: "family", kind: "lost_contact", status: "open", familyContactId: mother.id, message: "No answer for five days.", contactPhone: c.phone, locale: "te", requesterUserId: null });
    const events = await db.select().from(s.helpRequestEvents).where(eq(s.helpRequestEvents.helpRequestId, request!.id));
    expect(events.map((e) => e.action)).toEqual(["created"]);
    const [alert] = await jobsByDedupe(`notify-staff:family-report:${events[0]!.id}`);
    expect(alert).toMatchObject({ type: "notifications.dispatch_staff" });
    expect(alert!.payload).toMatchObject({ event: "family.cannot_reach", permission: "candidates.manage", data: { workerName: "K. Ravi Kumar", cvCode: c.code, relation: "mother", countryName: "Qatar" }, link: `/admin/help-requests/${request!.id}` });
    expect(JSON.stringify(alert!.payload)).not.toContain(mother.phone);
    expect(JSON.stringify(alert!.payload)).not.toContain("five days");
    const [log] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, request!.id), eq(s.auditLogs.action, "family_report.created")));
    expect(log).toMatchObject({ actorType: "anonymous", actorUserId: null });
    // Like a worker's request: the team is reminded once if nobody takes it (help_requests.remind_after_minutes, 30 by default).
    const reminders = await jobsByDedupe(`help_requests.remind:${request!.id}`);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ type: "help_requests.remind", payload: { helpRequestId: request!.id } });
    const delay = new Date(reminders[0]!.runAt).getTime() - before;
    expect(delay).toBeGreaterThanOrEqual(30 * 60_000 - 5_000);
    expect(delay).toBeLessThanOrEqual(30 * 60_000 + 60_000);

    const again = await service.openFamilyReport(motherToken, { locale: "te" }, { ipHash: ip() });
    expect(again.reportedAt).toBeNull();
    expect(again.alreadyReportedAt).toBeInstanceOf(Date);
    expect(await db.select().from(s.helpRequests).where(eq(s.helpRequests.cvSubmissionId, c.id))).toHaveLength(1);
    expect(await db.select().from(s.helpRequestEvents).where(eq(s.helpRequestEvents.helpRequestId, request!.id))).toHaveLength(1);
    expect((await queries.getFamilyPage(motherToken))?.reportedAt).toBeInstanceOf(Date);

    const wifeToken = issueFamilyLink(wife.id, 730).token;
    const joined = await service.openFamilyReport(wifeToken, { message: "Phone switched off.", locale: "en" }, { ipHash: ip() });
    expect(joined.reportedAt).toBeInstanceOf(Date);
    expect(await db.select().from(s.helpRequests).where(eq(s.helpRequests.cvSubmissionId, c.id))).toHaveLength(1);
    const after = await db.select().from(s.helpRequestEvents).where(and(eq(s.helpRequestEvents.helpRequestId, request!.id), eq(s.helpRequestEvents.action, "family_report")));
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ note: "Phone switched off.", metadata: { familyContactId: wife.id } });
    expect((await service.openFamilyReport(wifeToken, { locale: "en" }, { ipHash: ip() })).alreadyReportedAt).toBeInstanceOf(Date);

    await expect(service.openFamilyReport(signToken("worker_review", wife.id, 3600).token, { locale: "en" }, { ipHash: ip() })).rejects.toMatchObject({ code: "not_found" });
    await setFlag("ops.help_requests", false);
    try {
      await expect(service.openFamilyReport(wifeToken, { locale: "en" }, { ipHash: ip() })).rejects.toMatchObject({ code: "feature_off" });
    } finally {
      await setFlag("ops.help_requests", true);
    }
  });

  it("stops and restarts messages from the family page", async () => {
    const ctx = await staffContext("candidates.manage");
    const added = await service.addFamilyContact(input(), { source: "staff", ctx, cvSubmissionId: (await cv()).id });
    const { token } = issueFamilyLink(added.id, 730);

    expect(await service.setFamilyMessagesStopped(token, true, { ipHash: ip() })).toEqual({ stopped: true });
    expect((await contactById(added.id))!.messagesStoppedAt).toBeInstanceOf(Date);
    expect((await messagesOf(added.id))[0]!.status).toBe("cancelled");
    expect((await queries.getFamilyPage(token))?.messagesStoppedAt).toBeInstanceOf(Date);

    expect(await service.setFamilyMessagesStopped(token, false, { ipHash: ip() })).toEqual({ stopped: false });
    expect((await contactById(added.id))!.messagesStoppedAt).toBeNull();
    const actions = (await db.select().from(s.auditLogs).where(eq(s.auditLogs.entityId, added.id))).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["family_contact.messages_stopped", "family_contact.messages_resumed"]));
    await expect(service.setFamilyMessagesStopped(signToken("skill-videos", added.id, 3600).token, true, { ipHash: ip() })).rejects.toMatchObject({ code: "not_found" });
  });

  it("deletes contacts after the retention period, also while switched off", async () => {
    const now = new Date();
    const old = await cv({ status: "departed", statusChangedAt: new Date(now.getTime() - 800 * DAY) });
    const oldContact = await contactRow(old.id);
    await db.insert(s.workerFamilyMessages).values({ contactId: oldContact.id, kind: "welcome", route: "staff_whatsapp", status: "sent", sentAt: now });
    await service.openFamilyReport(issueFamilyLink(oldContact.id, 730).token, { locale: "en" }, { ipHash: ip() });
    const recent = await cv({ status: "departed", statusChangedAt: new Date(now.getTime() - 100 * DAY) });
    const recentContact = await contactRow(recent.id);
    const held = await cv({ status: "on_hold", statusChangedAt: new Date(now.getTime() - 31 * DAY) });
    const heldContact = await contactRow(held.id);
    const justHeld = await cv({ status: "on_hold", statusChangedAt: new Date(now.getTime() - 5 * DAY) });
    const justHeldContact = await contactRow(justHeld.id);
    // A plan that stalled at Visa is bounded by keep_days as well; a recent Visa stage is kept.
    const staleVisa = await cv({ status: "visa", statusChangedAt: new Date(now.getTime() - 2000 * DAY) });
    const staleVisaContact = await contactRow(staleVisa.id);
    const visa = await cv({ status: "visa", statusChangedAt: new Date(now.getTime() - 100 * DAY) });
    const visaContact = await contactRow(visa.id);

    await setFlag("ops.family_contacts", false);
    try {
      await service.cleanupFamilyContacts(now);
    } finally {
      await setFlag("ops.family_contacts", true);
    }

    const ids = [oldContact.id, recentContact.id, heldContact.id, justHeldContact.id, staleVisaContact.id, visaContact.id];
    const left = (await db.select({ id: s.workerFamilyContacts.id }).from(s.workerFamilyContacts).where(inArray(s.workerFamilyContacts.id, ids))).map((r) => r.id);
    expect(left.sort()).toEqual([recentContact.id, justHeldContact.id, visaContact.id].sort());
    expect(await messagesOf(oldContact.id)).toHaveLength(0);
    const [request] = await db.select().from(s.helpRequests).where(eq(s.helpRequests.cvSubmissionId, old.id));
    expect(request).toMatchObject({ familyContactId: null, source: "family" });

    const logs = await db.select().from(s.auditLogs).where(and(inArray(s.auditLogs.entityId, [oldContact.id, heldContact.id, staleVisaContact.id]), eq(s.auditLogs.action, "family_contact.removed")));
    expect(logs).toHaveLength(3);
    expect(logs.map((l) => (l.metadata as { rule: string }).rule).sort()).toEqual(["after_travel", "after_travel", "not_travelling"]);
    for (const l of logs) expect(l).toMatchObject({ actorType: "system", metadata: { reason: "retention" } });
  });
});
