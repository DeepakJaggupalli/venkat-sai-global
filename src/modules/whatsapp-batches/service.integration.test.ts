/**
 * Integration tests for WhatsApp templates and send to many against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_whatsapp
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_whatsapp npx vitest run --project integration src/modules/whatsapp-batches
 *   node scripts/test-db.mjs vsg_test_whatsapp --drop
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("WhatsApp send to many (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq, inArray, lte } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { absoluteUrl } = await import("@/lib/env");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createUser, staffContext } = await import("@/modules/organizations/testing");
  const service = await import("./service");
  const queries = await import("./queries");
  const templates = await import("./templates");
  const optOutService = await import("./opt-out-service");
  const { whatsappOptedOut } = await import("./opt-outs");
  const { loadSource } = await import("./sources");
  const { matchWhatsappHref } = await import("@/modules/operations/cv-matching");
  const { standardBody } = await import("./i18n");
  const { createBatchSchema, optOutPhoneSchema, ownTemplateSchema, standardTemplateSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type WhatsappFrom = import("./rules").WhatsappFrom;

  const DAY = 86_400_000;
  const FEATURE_KEY = "ops.whatsapp_batches";
  // Other switches the tests below turn off and on (restored afterwards).
  const FLAG_KEYS = [FEATURE_KEY, "ops.employer_shortlists", "ops.qr_checkin"] as const;
  const SETTING_KEYS = ["whatsapp_batches.max_recipients", "whatsapp_batches.daily_opens_per_staff", "whatsapp_batches.repeat_gap_days", "whatsapp_batches.keep_days"];
  // Shared rows this file changes; put back afterwards so other test files see the database as they left it.
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];
  let sender: StaffContext;
  let planner: StaffContext;
  let editor: StaffContext;
  let viewer: StaffContext;
  let recruiter: StaffContext;

  beforeAll(async () => {
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    savedFlags = await db.select().from(s.featureFlags).where(inArray(s.featureFlags.key, [...FLAG_KEYS]));
    await setFeatureFlag(FEATURE_KEY, true, null);
    await setSetting("whatsapp_batches.max_recipients", 100, null);
    await setSetting("whatsapp_batches.daily_opens_per_staff", 150, null);
    await setSetting("whatsapp_batches.repeat_gap_days", 3, null);
    await setSetting("whatsapp_batches.keep_days", 365, null);
    sender = staffContext(await createUser({ isStaff: true, displayName: "WhatsApp sender" }), ["candidates.view", "candidates.manage", "candidates.view_contact"]);
    planner = staffContext(await createUser({ isStaff: true, displayName: "WhatsApp planner" }), ["candidates.view", "candidates.manage"]);
    editor = staffContext(await createUser({ isStaff: true, displayName: "Template editor" }), ["notifications.templates"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "CV viewer" }), ["candidates.view"]);
    // Also sees requirements, shortlists and bookings (sender above is a custom role without the bookings permission).
    recruiter = staffContext(await createUser({ isStaff: true, displayName: "Recruiter" }), ["candidates.view", "candidates.manage", "candidates.view_contact", "requirements.view", "recruitment.assessments"]);
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await db.delete(s.featureFlags).where(inArray(s.featureFlags.key, [...FLAG_KEYS]));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await pool.end();
  });

  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const token = () => `ZQ${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;

  /** A CV in a test-only trade, so the Applicants filter (q = the token) finds exactly this test's CVs. */
  async function cv(opts: { phone: string; trade: string; name?: string; minutesAgo?: number }) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-W${randomUUID().slice(0, 8).toUpperCase()}`,
        name: opts.name ?? "Ravi Kumar",
        phone: opts.phone,
        tradeLabel: opts.trade,
        consentToContact: true,
        createdAt: new Date(Date.now() - (opts.minutesAgo ?? 0) * 60_000),
      })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code });
    return row!;
  }

  const filterFrom = (q: string): WhatsappFrom => ({ kind: "cv_filter", filters: { q } });
  const keys = (ids: readonly string[]) => ids.map((id) => `cv:${id}`);
  const input = (from: WhatsappFrom, people: string[], extra: Record<string, unknown> = {}) =>
    createBatchSchema.parse({ "from": from, people, "template": "interview_invite", "language": "en", "title": "Test batch", "job": "Pipe welder", "country": "UAE", "date": "Saturday, 12 December 2026", "time": "9:30 am", "venue": "Hyderabad office", ...extra });
  const rowsOf = async (batchId: string) => db.select().from(s.whatsappBatchRecipients).where(eq(s.whatsappBatchRecipients.batchId, batchId)).orderBy(s.whatsappBatchRecipients.position);
  const audits = async (entityId: string) => (await db.select({ action: s.auditLogs.action, actorType: s.auditLogs.actorType }).from(s.auditLogs).where(eq(s.auditLogs.entityId, entityId)).orderBy(s.auditLogs.id)).map((a) => (a.actorType === "system" ? `${a.action} (system)` : a.action));
  const code = async (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string; message?: string }) => e.code ?? e.message ?? String(e));
  const fieldErrors = async (p: Promise<unknown>): Promise<Record<string, string[]>> => p.then(() => ({}), (e: { fieldErrors?: Record<string, string[]> }) => e.fieldErrors ?? {});
  const textOf = (href: string) => decodeURIComponent(new URL(href).searchParams.get("text") ?? "");

  async function requirement() {
    const [row] = await db
      .insert(s.requirementRequests)
      .values({ code: `VSG-REQ-W${randomUUID().slice(0, 8).toUpperCase()}`, source: "staff_entry", title: "Pipe fitters for a refinery", contactName: "HR manager", totalPositions: 4, status: "approved", organizationName: "Sample company", submittedAt: new Date() })
      .returning({ id: s.requirementRequests.id });
    return row!;
  }

  /** A People Portal profile whose account has this mobile number. */
  async function profile(opts: { phone: string; dateOfBirth: string }) {
    const user = await createUser({ displayName: "Suresh Naidu" });
    await db.update(s.users).set({ phone: opts.phone }).where(eq(s.users.id, user.id));
    const [row] = await db.insert(s.candidateProfiles).values({ userId: user.id, currentJobTitle: "Pipe fitter", dateOfBirth: opts.dateOfBirth }).returning({ id: s.candidateProfiles.id });
    return row!;
  }

  async function withdrawnAccount(accountPhone: string) {
    const user = await createUser({ displayName: "Account holder" });
    await db.update(s.users).set({ phone: accountPhone }).where(eq(s.users.id, user.id));
    await db.insert(s.consentRecords).values({ userId: user.id, purpose: "whatsapp_updates", granted: false, source: "settings" });
    return user;
  }

  // Shared between the tests below (they run in order).
  let first = { batchId: "", ids: [] as string[], phones: [] as string[] };

  it("makes a batch from a filtered Applicants list, leaving out repeated numbers, opt-outs, account withdrawals and bad numbers", async () => {
    const t = token();
    const trade = `Pipe welder ${t}`;
    const [p1, p2, p3, p4] = [phone(), phone(), phone(), phone()];
    const a = await cv({ phone: p1, trade, minutesAgo: 1 });
    const b = await cv({ phone: p2, trade, minutesAgo: 2 });
    const c = await cv({ phone: p1, trade, minutesAgo: 3 });
    const d = await cv({ phone: p3, trade, minutesAgo: 4 });
    const e = await cv({ phone: p4, trade, minutesAgo: 5 });
    const f = await cv({ phone: "12345", trade, minutesAgo: 6 });
    await optOutService.addOptOutForPhone(sender, optOutPhoneSchema.parse({ phone: p3, scope: "all", reason: "asked" }));
    await withdrawnAccount(p4);

    const from = filterFrom(t);
    const data = await queries.newBatchPageData(sender, from);
    expect(data?.people.map((p) => p.key)).toEqual(keys([a.id, b.id, c.id, d.id, e.id, f.id]));
    expect(data?.people.find((p) => p.key === `cv:${c.id}`)?.flags.duplicate).toBe(true);
    expect(data?.people.find((p) => p.key === `cv:${d.id}`)?.flags.optOut).toBe("all");
    expect(data?.people.find((p) => p.key === `cv:${e.id}`)?.flags.optOut).toBe("all");
    expect(data?.people.find((p) => p.key === `cv:${f.id}`)?.flags.noPhone).toBe(true);
    expect(data?.source.label).not.toContain(t);
    expect(JSON.stringify(data)).not.toContain(p1.slice(-8));

    // Ticking everyone still keeps only the people the template can go to; the order is the source order.
    const { id } = await service.createBatch(sender, input(from, keys([f.id, e.id, d.id, c.id, b.id, a.id])));
    const rows = await rowsOf(id);
    expect(rows.map((r) => r.cvSubmissionId)).toEqual([a.id, b.id]);
    expect(rows.map((r) => r.position)).toEqual([1, 2]);
    const [batch] = await db.select().from(s.whatsappBatches).where(eq(s.whatsappBatches.id, id));
    expect(batch).toMatchObject({ status: "open", builtInKey: "interview_invite", purpose: "update", language: "en", sourceKind: "cv_filter", sourceId: null, excluded: { duplicate: 1, opted_out: 2, no_phone: 1 } });
    expect(batch!.body).toBe(standardBody("interview_invite", "en"));
    expect(batch!.sharedValues).toEqual({ job: "Pipe welder", country: "UAE", date: "Saturday, 12 December 2026", time: "9:30 am", venue: "Hyderabad office" });
    expect(await audits(id)).toEqual(["whatsapp_batch.created"]);

    const queue = await queries.getBatchQueue(sender, id);
    expect(queue?.counts).toEqual({ toSend: 2, sent: 0, skipped: 0, opened: 0 });
    expect(JSON.stringify(queue)).not.toContain(p1.slice(-8));
    first = { batchId: id, ids: [a.id, b.id], phones: [p1, p2] };
  });

  it("checks permissions, the values the message uses and the link", async () => {
    const t = token();
    const one = await cv({ phone: phone(), trade: `Mason ${t}` });
    const from: WhatsappFrom = { kind: "cv", id: one.id };
    expect(await code(service.createBatch(viewer, input(from, keys([one.id]))))).toBe("forbidden");
    expect(await code(loadSource(sender, { kind: "slot", id: randomUUID() }))).toBe("forbidden");
    expect(await queries.newBatchPageData(sender, { kind: "cv", id: randomUUID() })).toBeNull();

    const alert = (link?: string) => input(from, keys([one.id]), { template: "job_alert", link });
    expect(Object.keys(await fieldErrors(service.createBatch(sender, input(from, keys([one.id]), { venue: "" }))))).toEqual(["venue"]);
    expect(Object.keys(await fieldErrors(service.createBatch(sender, alert())))).toEqual(["link"]);
    expect((await fieldErrors(service.createBatch(sender, alert("https://jobs.example.org/apply"))))["link"]?.[0]).toMatch(/our own website/);
    const { id } = await service.createBatch(sender, alert(absoluteUrl("/jobs/pipe-welder")));
    // Values the template does not use are not kept.
    const [batch] = await db.select().from(s.whatsappBatches).where(eq(s.whatsappBatches.id, id));
    expect(Object.keys(batch!.sharedValues).sort()).toEqual(["country", "job", "link"]);
    expect(batch!.purpose).toBe("job_alert");
  });

  it("opens a chat for the current number with the message, logs it and records the first opening", async () => {
    const [ra] = await rowsOf(first.batchId);
    expect(await code(service.openRecipientChat(planner, first.batchId, ra!.id))).toBe("forbidden");
    expect(await code(service.openRecipientChat(sender, first.batchId, randomUUID()))).toBe("not_found");

    const href = await service.openRecipientChat(sender, first.batchId, ra!.id);
    expect(href.startsWith(`https://wa.me/${first.phones[0]!.replace(/\D/g, "")}?text=`)).toBe(true);
    const text = textOf(href);
    expect(text).toContain("Hello Ravi");
    expect(text).toContain("Pipe welder (UAE)");
    expect(text).toContain("Hyderabad office");
    expect(text).not.toMatch(/[{}]/);
    expect(text).not.toContain("STOP");

    const [opened] = await db.select().from(s.whatsappBatchRecipients).where(eq(s.whatsappBatchRecipients.id, ra!.id));
    expect(opened).toMatchObject({ status: "to_send", openedByUserId: sender.user.id });
    const logs = await db.select().from(s.dataAccessLogs).where(and(eq(s.dataAccessLogs.subjectId, first.ids[0]!), eq(s.dataAccessLogs.actorUserId, sender.user.id)));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ accessType: "share", reason: "WhatsApp: Interview invite" });

    // Opening again keeps the first opening time.
    await service.openRecipientChat(sender, first.batchId, ra!.id, new Date(Date.now() + 60_000));
    const [again] = await db.select().from(s.whatsappBatchRecipients).where(eq(s.whatsappBatchRecipients.id, ra!.id));
    expect(again!.openedAt?.getTime()).toBe(opened!.openedAt?.getTime());
  });

  it("checks opt-outs again when a chat opens and skips the person", async () => {
    const [, rb] = await rowsOf(first.batchId);
    await optOutService.addOptOutForPhone(planner, optOutPhoneSchema.parse({ phone: first.phones[1], scope: "all", reason: "replied_stop" }));
    expect(await code(service.openRecipientChat(sender, first.batchId, rb!.id))).toBe("invalid_state");
    const [row] = await db.select().from(s.whatsappBatchRecipients).where(eq(s.whatsappBatchRecipients.id, rb!.id));
    expect(row).toMatchObject({ status: "skipped", skipReason: "opted_out" });
    expect(await whatsappOptedOut(first.phones[1]!, "update")).toBe(true);
  });

  it("marks opened chats as sent, then closes the batch", async () => {
    expect(await service.markOpenedAsSent(planner, first.batchId)).toEqual({ marked: 1 });
    expect(await service.markOpenedAsSent(planner, first.batchId)).toEqual({ marked: 0 });
    await service.closeBatch(planner, first.batchId);
    expect(await code(service.closeBatch(planner, first.batchId))).toBe("conflict");
    const [ra] = await rowsOf(first.batchId);
    expect(await code(service.openRecipientChat(sender, first.batchId, ra!.id))).toBe("invalid_state");
    expect(await code(service.undoRecipient(planner, { batchId: first.batchId, recipientId: ra!.id }))).toBe("invalid_state");
    expect(await audits(first.batchId)).toEqual(["whatsapp_batch.created", "whatsapp_batch.closed"]);
    const list = await queries.listBatches(planner, { tab: "closed", q: undefined, page: 1 });
    expect(list.items.find((b) => b.id === first.batchId)?.counts).toEqual({ toSend: 0, sent: 1, skipped: 1, opened: 1 });
  });

  it("marks people sent or skipped, records STOP and wrong numbers as opt-outs, and undoes", async () => {
    const t = token();
    const trade = `Electrician ${t}`;
    const phones = [phone(), phone(), phone()];
    const people = [await cv({ phone: phones[0]!, trade, minutesAgo: 1 }), await cv({ phone: phones[1]!, trade, minutesAgo: 2 }), await cv({ phone: phones[2]!, trade, minutesAgo: 3 })];
    const { id } = await service.createBatch(planner, input(filterFrom(t), keys(people.map((p) => p.id)), { template: "job_alert", link: absoluteUrl("/jobs/electrician") }));
    const [r1, r2, r3] = await rowsOf(id);
    const ref = (r: { id: string }) => ({ batchId: id, recipientId: r.id });

    expect(await code(service.markRecipient(viewer, { ...ref(r1!), status: "sent" }))).toBe("forbidden");
    expect(await service.markRecipient(planner, { ...ref(r1!), status: "sent" })).toEqual({ remaining: 2, optOutAdded: false });
    expect(await code(service.markRecipient(sender, { ...ref(r1!), status: "sent" }))).toBe("conflict");

    expect(await service.markRecipient(planner, { ...ref(r2!), status: "skipped", skipReason: "opted_out" })).toEqual({ remaining: 1, optOutAdded: true });
    expect(await whatsappOptedOut(phones[1]!, "job_alert")).toBe(true);
    expect(await whatsappOptedOut(phones[1]!, "update")).toBe(false);

    expect(await service.markRecipient(planner, { ...ref(r3!), status: "skipped", skipReason: "wrong_number" })).toEqual({ remaining: 0, optOutAdded: true });
    expect(await whatsappOptedOut(phones[2]!, "update")).toBe(true);

    expect(await service.undoRecipient(planner, ref(r2!))).toEqual({ optOutKept: true });
    expect(await code(service.undoRecipient(planner, ref(r2!)))).toBe("conflict");
    const [back] = await db.select().from(s.whatsappBatchRecipients).where(eq(s.whatsappBatchRecipients.id, r2!.id));
    expect(back).toMatchObject({ status: "to_send", skipReason: null, doneAt: null });
    expect(await whatsappOptedOut(phones[1]!, "job_alert")).toBe(true);

    // The job alert ends with the STOP line; a job-alert opt-out blocks the chat when it opens.
    const [s1] = await db.select().from(s.whatsappBatchRecipients).where(eq(s.whatsappBatchRecipients.id, r1!.id));
    expect(s1!.status).toBe("sent");
    expect(await code(service.openRecipientChat(sender, id, r2!.id))).toBe("invalid_state");

    // The opt-out list shows masked numbers only.
    const list = await optOutService.listOptOuts(planner, 1);
    const masked = list.items.map((o) => o.phoneMasked).join(" ");
    expect(masked).not.toContain(phones[2]!.slice(-8));

    // The same job alert to the same number within the repeat gap is left out; another template is fine.
    const again = input({ kind: "cv", id: people[0]!.id }, keys([people[0]!.id]), { template: "job_alert", link: absoluteUrl("/jobs/electrician") });
    expect(Object.keys(await fieldErrors(service.createBatch(planner, again)))).toEqual(["people"]);
    await expect(service.createBatch(planner, input({ kind: "cv", id: people[0]!.id }, keys([people[0]!.id])))).resolves.toMatchObject({ id: expect.any(String) });
  });

  it("keeps to the daily cap of first chat openings", async () => {
    const capped = staffContext(await createUser({ isStaff: true, displayName: "Busy sender" }), ["candidates.view", "candidates.manage", "candidates.view_contact"]);
    await setSetting("whatsapp_batches.daily_opens_per_staff", 10, null);
    try {
      const t = token();
      const people = [];
      for (let i = 0; i < 11; i++) people.push(await cv({ phone: phone(), trade: `Fitter ${t}`, minutesAgo: i + 1 }));
      const { id } = await service.createBatch(capped, input(filterFrom(t), keys(people.map((p) => p.id))));
      const rows = await rowsOf(id);
      await db
        .update(s.whatsappBatchRecipients)
        .set({ openedAt: new Date(), openedByUserId: capped.user.id })
        .where(and(eq(s.whatsappBatchRecipients.batchId, id), lte(s.whatsappBatchRecipients.position, 10)));
      expect(await queries.openedToday(capped)).toEqual({ count: 10, cap: 10 });
      expect(await code(service.openRecipientChat(capped, id, rows[10]!.id))).toBe("rate_limited");
      // Reopening a chat opened before is not a new opening.
      await expect(service.openRecipientChat(capped, id, rows[0]!.id)).resolves.toMatch(/^https:\/\/wa\.me\//);
    } finally {
      await setSetting("whatsapp_batches.daily_opens_per_staff", 150, null);
    }
  });

  it("keeps our own templates, rewords standard ones per language and archives", async () => {
    const own = ownTemplateSchema.parse({ title: `Medical reminder ${token()}`, purpose: "update", bodyEn: "Hello {name}\nYour medical is on {date}.", bodyHi: "", bodyTe: "" });
    expect(await code(templates.saveOwnTemplate(sender, own))).toBe("forbidden");
    const { ref } = await templates.saveOwnTemplate(editor, own);
    expect(ref).toMatch(/^own:/);
    const listed = await templates.listTemplates(planner, { activeOnly: true });
    expect(listed.find((x) => x.ref === ref)).toMatchObject({ standard: false, purpose: "update", bodies: { en: "Hello {name}\nYour medical is on {date}.", hi: null, te: null } });
    expect(listed.slice(0, 6).map((x) => x.ref)).toEqual(["interview_invite", "trade_test_reminder", "documents_needed", "medical_visa_update", "ticket_ready", "job_alert"]);

    await templates.saveStandardTemplate(editor, standardTemplateSchema.parse({ key: "ticket_ready", bodyEn: "Hello {name}, your ticket is ready. Travel date: {date}" }));
    const reworded = await templates.resolveTemplate("ticket_ready");
    expect(reworded).toMatchObject({ reworded: ["en"], bodies: { en: "Hello {name}, your ticket is ready. Travel date: {date}", hi: standardBody("ticket_ready", "hi") } });
    await templates.saveStandardTemplate(editor, standardTemplateSchema.parse({ key: "ticket_ready", bodyEn: "" }));
    expect((await templates.resolveTemplate("ticket_ready"))?.bodies.en).toBe(standardBody("ticket_ready", "en"));

    const one = await cv({ phone: phone(), trade: `Rigger ${token()}` });
    const from: WhatsappFrom = { kind: "cv", id: one.id };
    expect(Object.keys(await fieldErrors(service.createBatch(planner, input(from, keys([one.id]), { template: ref, language: "hi" }))))).toEqual(["language"]);
    await templates.setTemplateActive(editor, { ref, active: false });
    expect((await templates.listTemplates(planner, { activeOnly: true })).some((x) => x.ref === ref)).toBe(false);
    expect(Object.keys(await fieldErrors(service.createBatch(planner, input(from, keys([one.id]), { template: ref }))))).toEqual(["template"]);
    await templates.setTemplateActive(editor, { ref, active: true });
    const { id } = await service.createBatch(planner, input(from, keys([one.id]), { template: ref }));
    const [batch] = await db.select().from(s.whatsappBatches).where(eq(s.whatsappBatches.id, id));
    expect(batch).toMatchObject({ templateId: ref.slice(4), builtInKey: null, sharedValues: { date: "Saturday, 12 December 2026" } });
    expect(await audits(ref.slice(4))).toEqual(["whatsapp_template.saved", "whatsapp_template.archived", "whatsapp_template.restored"]);
  });

  it("shows the CV page card: opt-out, account choice and what was sent", async () => {
    const card = await queries.cvWhatsappCard(planner, first.ids[0]!);
    expect(card).toMatchObject({ hasPhone: true, optOut: null, accountBlock: null, sentTotal: 1, waiting: [] });
    expect(card?.history[0]).toMatchObject({ batchId: first.batchId, templateTitle: "Interview invite", language: "en", batchOpen: false });
    expect(card?.phoneMasked).not.toContain(first.phones[0]!.slice(-8));
    expect((await queries.cvWhatsappCard(planner, first.ids[1]!))?.optOut).toMatchObject({ scope: "all", reason: "replied_stop" });

    const p = phone();
    const withAccount = await cv({ phone: p, trade: `Painter ${token()}` });
    const user = await createUser({ displayName: "Alerts off" });
    await db.update(s.users).set({ phone: p }).where(eq(s.users.id, user.id));
    await db.insert(s.notificationPreferences).values({ userId: user.id, category: "job_alerts", channel: "whatsapp", enabled: false });
    expect((await queries.cvWhatsappCard(planner, withAccount.id))?.accountBlock).toBe("job_alerts");
    expect(await whatsappOptedOut(p, "job_alert")).toBe(true);
    expect(await whatsappOptedOut(p, "update")).toBe(false);

    await optOutService.addOptOutForCv(planner, { cvSubmissionId: withAccount.id, scope: "job_alerts", reason: "asked" });
    const entry = (await queries.cvWhatsappCard(planner, withAccount.id))?.optOut;
    expect(entry).toMatchObject({ scope: "job_alerts", reason: "asked" });
    await optOutService.removeOptOut(planner, entry!.id);
    expect((await queries.cvWhatsappCard(planner, withAccount.id))?.optOut).toBeNull();
    expect(await audits(entry!.id)).toEqual(["whatsapp_opt_out.added", "whatsapp_opt_out.removed"]);
  });

  it("closes batches left open for 14 days and deletes batches past the keep period, keeping opt-outs", async () => {
    const t = token();
    const one = await cv({ phone: phone(), trade: `Driver ${t}` });
    const stale = await service.createBatch(planner, input({ kind: "cv", id: one.id }, keys([one.id])));
    const old = await service.createBatch(planner, input({ kind: "cv", id: one.id }, keys([one.id]), { template: "medical_visa_update", note: "Your medical is booked." }));
    const now = new Date();
    await db.update(s.whatsappBatches).set({ createdAt: new Date(now.getTime() - 15 * DAY) }).where(eq(s.whatsappBatches.id, stale.id));
    await db.update(s.whatsappBatches).set({ createdAt: new Date(now.getTime() - 400 * DAY) }).where(eq(s.whatsappBatches.id, old.id));
    const optOutsBefore = await db.select({ id: s.whatsappOptOuts.id }).from(s.whatsappOptOuts);

    const summary = await service.runWhatsappBatchesDaily(now);
    expect(summary.closed).toBeGreaterThanOrEqual(1);
    expect(summary.deleted).toBeGreaterThanOrEqual(1);
    const [closed] = await db.select().from(s.whatsappBatches).where(eq(s.whatsappBatches.id, stale.id));
    expect(closed).toMatchObject({ status: "closed", closedByUserId: null });
    expect(await db.select().from(s.whatsappBatches).where(eq(s.whatsappBatches.id, old.id))).toEqual([]);
    expect(await rowsOf(old.id)).toEqual([]);
    expect(await audits(old.id)).toEqual(["whatsapp_batch.created", "whatsapp_batch.removed (system)"]);
    expect(await db.select({ id: s.whatsappOptOuts.id }).from(s.whatsappOptOuts)).toHaveLength(optOutsBefore.length);
    expect(await service.runWhatsappBatchesDaily(now)).toMatchObject({ deleted: 0 });
  });

  it("reads a shortlist's profiles, leaves under-18s out of job alerts only, and follows the shortlist switch", async () => {
    const req = await requirement();
    const adult = await profile({ phone: phone(), dateOfBirth: "1990-01-01" });
    const minor = await profile({ phone: phone(), dateOfBirth: new Date(Date.now() - 17 * 365 * DAY).toISOString().slice(0, 10) });
    const undecided = await cv({ phone: phone(), trade: `Pipe fitter ${token()}` });
    const [list] = await db.insert(s.employerShortlists).values({ code: `VSG-SHL-W${randomUUID().slice(0, 8).toUpperCase()}`, requirementId: req.id, title: "Pipe fitters, first batch" }).returning({ id: s.employerShortlists.id });
    await db.insert(s.employerShortlistItems).values([
      { shortlistId: list!.id, candidateId: adult.id, number: 1, trade: "Pipe fitter", decision: "interview", decidedAt: new Date() },
      { shortlistId: list!.id, candidateId: minor.id, number: 2, trade: "Pipe fitter", decision: "interview", decidedAt: new Date() },
      { shortlistId: list!.id, cvSubmissionId: undecided.id, number: 3, trade: "Pipe fitter" },
    ]);
    const from: WhatsappFrom = { kind: "shortlist", id: list!.id, decision: "interview" };
    const both = [`profile:${adult.id}`, `profile:${minor.id}`];

    // The shortlist page's own permission (requirements.view) is needed.
    expect(await code(loadSource(sender, from))).toBe("forbidden");
    const data = await queries.newBatchPageData(recruiter, from);
    expect(data?.people.map((p) => p.key)).toEqual(both);
    expect(data?.people.map((p) => p.flags.minor)).toEqual([false, true]);
    expect(data?.people[0]).toMatchObject({ trade: "Pipe fitter", ref: null, flags: { noPhone: false } });
    expect((await loadSource(recruiter, { kind: "shortlist", id: list!.id }))?.people).toHaveLength(3);

    const alert = await service.createBatch(recruiter, input(from, both, { template: "job_alert", link: absoluteUrl("/jobs/pipe-fitter") }));
    expect((await rowsOf(alert.id)).map((r) => r.candidateId)).toEqual([adult.id]);
    const [alertBatch] = await db.select().from(s.whatsappBatches).where(eq(s.whatsappBatches.id, alert.id));
    expect(alertBatch!.excluded).toEqual({ minor: 1 });
    const invite = await service.createBatch(recruiter, input(from, both));
    expect((await rowsOf(invite.id)).map((r) => r.candidateId)).toEqual([adult.id, minor.id]);

    await setFeatureFlag("ops.employer_shortlists", false, null);
    try {
      expect(await loadSource(recruiter, from)).toBeNull();
      expect(await code(service.createBatch(recruiter, input(from, both)))).toBe("not_found");
    } finally {
      await setFeatureFlag("ops.employer_shortlists", true, null);
    }
  });

  it("reads a slot's bookings, fills the entry pass only while QR check-in is on, and keeps booking holders to bookings staff", async () => {
    const [slot] = await db
      .insert(s.bookingSlots)
      .values({ code: `VSG-SLT-W${randomUUID().slice(0, 8).toUpperCase()}`, kind: "trade_test", title: "6G pipe welding test", trade: "Pipe welder", date: "2026-12-20", startTime: "09:30", venue: "Visakhapatnam workshop", capacity: 10 })
      .returning({ id: s.bookingSlots.id });
    const booking = async (status: "booked" | "attended") => {
      const [row] = await db
        .insert(s.slotBookings)
        .values({ code: `VSG-BKG-W${randomUUID().slice(0, 8).toUpperCase()}`, slotId: slot!.id, name: "Anil Reddy", phone: phone(), trade: "Pipe welder", status, consentToContact: true })
        .returning({ id: s.slotBookings.id, code: s.slotBookings.code });
      return row!;
    };
    const booked = await booking("booked");
    const attended = await booking("attended");
    const from: WhatsappFrom = { kind: "slot", id: slot!.id };

    expect(await code(loadSource(sender, from))).toBe("forbidden");
    const data = await queries.newBatchPageData(recruiter, from);
    expect(data?.people.map((p) => p.key)).toEqual([`booking:${booked.id}`]);
    expect(data?.people[0]).toMatchObject({ ref: booked.code, trade: "Pipe welder", firstName: "Anil" });
    expect(data?.prefill.en).toMatchObject({ job: "6G pipe welding test", venue: "Visakhapatnam workshop", time: expect.stringMatching(/9:30/) });
    expect((await loadSource(recruiter, { ...from, all: true }))?.people.map((p) => p.id)).toEqual([booked.id, attended.id]);

    const { id } = await service.createBatch(recruiter, input(from, [`booking:${booked.id}`], { template: "trade_test_reminder" }));
    const [row] = await rowsOf(id);
    expect(row).toMatchObject({ slotBookingId: booked.id, cvSubmissionId: null, candidateId: null });
    expect((await queries.getBatchQueue(recruiter, id))?.rows[0]).toMatchObject({ kind: "booking", ref: booked.code, href: `/admin/bookings/${slot!.id}` });

    // Without the bookings permission, the batch, its queue, a follow-up batch and its chats are out of reach.
    expect(await code(queries.getBatchQueue(sender, id))).toBe("forbidden");
    expect(await code(loadSource(sender, { kind: "batch", id, all: true }))).toBe("forbidden");
    expect(await code(service.openRecipientChat(sender, id, row!.id))).toBe("forbidden");
    expect(await code(service.markRecipient(sender, { batchId: id, recipientId: row!.id, status: "sent" }))).toBe("forbidden");
    expect(await code(service.markOpenedAsSent(sender, id))).toBe("forbidden");
    expect(await code(service.closeBatch(sender, id))).toBe("forbidden");
    expect((await queries.pickerOptions(sender)).batches.some((b) => b.value === id)).toBe(false);
    expect((await queries.pickerOptions(recruiter)).batches.some((b) => b.value === id)).toBe(true);
    const listed = async (ctx: StaffContext) => (await queries.listBatches(ctx, { tab: "open", q: undefined, page: 1 })).items.some((b) => b.id === id);
    expect(await listed(sender)).toBe(false);
    expect(await listed(recruiter)).toBe(true);

    await setFeatureFlag("ops.qr_checkin", true, null);
    const withPass = textOf(await service.openRecipientChat(recruiter, id, row!.id));
    expect(withPass).toContain("Hello Anil");
    expect(withPass).toContain("Trade: Pipe welder");
    expect(withPass).toContain(absoluteUrl("/book/pass/"));
    const logs = await db.select().from(s.dataAccessLogs).where(and(eq(s.dataAccessLogs.subjectId, booked.id), eq(s.dataAccessLogs.actorUserId, recruiter.user.id)));
    expect(logs[0]).toMatchObject({ subjectType: "slot_booking", accessType: "share" });

    await setFeatureFlag("ops.qr_checkin", false, null);
    const withoutPass = textOf(await service.openRecipientChat(recruiter, id, row!.id));
    expect(withoutPass).not.toContain("/book/pass/");
    expect(withoutPass).not.toContain("entry pass");
    expect(withoutPass).not.toMatch(/[{}]/);
    await setFeatureFlag("ops.qr_checkin", true, null);
  });

  it("refuses the one-tap match WhatsApp for a number that opted out of job messages", async () => {
    const req = await requirement();
    const one = await cv({ phone: phone(), trade: `Pipe fitter ${token()}` });
    const target = { kind: "requirement", id: req.id } as const;
    const person = { kind: "cv", id: one.id } as const;
    await expect(matchWhatsappHref(recruiter, target, person)).resolves.toMatch(/^https:\/\/wa\.me\//);
    await optOutService.addOptOutForCv(recruiter, { cvSubmissionId: one.id, scope: "job_alerts", reason: "replied_stop" });
    expect(await code(matchWhatsappHref(recruiter, target, person))).toBe("forbidden");
  });
});
