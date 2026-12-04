/**
 * Integration tests for employer papers (service, queries and the daily expiry alert) against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_papers
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_papers npx vitest run --project integration src/modules/employer-papers
 *   node scripts/test-db.mjs vsg_test_papers --drop
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");
const STORAGE_DIR = path.resolve(process.env.VSG_TEST_STORAGE_DIR ?? path.join(process.cwd(), "..", "VenkatSaiGlobal-work", "docs-test", "storage-papers"));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Employer papers (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }
  Object.assign(process.env, { STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: STORAGE_DIR, CLAMAV_HOST: "" });

  const { and, eq, inArray, like } = await import("drizzle-orm");
  const { PDFDocument } = await import("pdf-lib");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { storeFile } = await import("@/modules/files");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { pgErrorInfo } = await import("@/modules/organizations/errors");
  const { addDays } = await import("@/modules/training/rules");
  const service = await import("./service");
  const queries = await import("./queries");
  const { runEmployerPaperExpiryAlerts } = await import("./alerts");
  const { employerPaperCreateSchema, employerPaperUpdateSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type RequirementStatus = import("@/db/schema/operations").RequirementStatus;

  const today = queries.businessToday();
  let manager: StaffContext;
  let viewer: StaffContext;
  // Settings this suite changes; restored afterwards so other suites sharing the database see their usual values.
  const TOUCHED_SETTINGS = ["employer_papers.expiry_warning_days", "notifications.business_inbox_email"];
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];

  beforeAll(async () => {
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, TOUCHED_SETTINGS));
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
    await db
      .insert(s.countries)
      .values([
        { code: "SA", name: "Saudi Arabia", isDestination: true },
        { code: "IN", name: "India", isDestination: false },
      ])
      .onConflictDoNothing();
    await setSetting("employer_papers.expiry_warning_days", 30, null);
    manager = await makeStaff(["requirements.view", "requirements.manage"]);
    viewer = await makeStaff(["requirements.view"]);
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, TOUCHED_SETTINGS));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await pool.end();
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
  });

  async function makeStaff(permissions: string[]): Promise<StaffContext> {
    const [u] = await db.insert(s.users).values({ displayName: "Papers test", email: `p-${randomUUID()}@vsg-test.invalid`, emailVerifiedAt: new Date(), isStaff: true }).returning();
    const [role] = await db.insert(s.roles).values({ scope: "platform", key: `p-${randomUUID().slice(0, 12)}`, name: "Test role", permissions }).returning();
    await db.insert(s.userRoles).values({ userId: u!.id, roleId: role!.id });
    return {
      user: { id: u!.id, email: u!.email, phone: null, emailVerifiedAt: u!.emailVerifiedAt, phoneVerifiedAt: null, displayName: u!.displayName, avatarFileId: null, status: u!.status, isStaff: true, locale: "en", timezone: null, hasPassword: false, twoFactorEnabled: false },
      roleKeys: [role!.key],
      permissions: new Set(permissions),
      isSuperAdmin: false,
    };
  }

  async function requirement(status: RequirementStatus, countryCode: string | null = "SA") {
    const code = `VSG-REQ-P${randomUUID().slice(0, 8).toUpperCase()}`;
    const [row] = await db
      .insert(s.requirementRequests)
      .values({ code, source: "staff_entry", title: "Papers test", contactName: "HR", totalPositions: 2, status, countryCode, organizationName: "Sample company", submittedAt: status === "draft" ? null : new Date() })
      .returning({ id: s.requirementRequests.id, status: s.requirementRequests.status, countryCode: s.requirementRequests.countryCode });
    return { ...row!, code };
  }

  async function upload(owner: StaffContext, purpose: "employer_paper" | "invoice" = "employer_paper") {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]).drawText(`Paper ${randomUUID()}`, { x: 50, y: 780, size: 14 });
    return storeFile({ data: await doc.save(), originalName: "paper.pdf", declaredMimeType: "application/pdf", purpose, ownerUserId: owner.user.id, visibility: "private" });
  }

  async function addPaper(ctx: StaffContext, requirementId: string, fields: Record<string, unknown> = {}) {
    const file = await upload(ctx);
    const input = employerPaperCreateSchema.parse({ requirementId, fileId: file.id, kind: "demand_letter", attestationStatus: "pending", ...fields });
    const { id } = await service.addEmployerPaper(ctx, input);
    return { id, fileId: file.id };
  }

  async function paper(id: string) {
    const [row] = await db.select().from(s.employerPapers).where(eq(s.employerPapers.id, id)).limit(1);
    return row;
  }

  async function fileRow(id: string) {
    const [row] = await db.select().from(s.files).where(eq(s.files.id, id)).limit(1);
    return row!;
  }

  async function auditFor(action: string, entityId: string) {
    return db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, action), eq(s.auditLogs.entityId, entityId)));
  }

  it("adds a paper with the manager's own upload and audits it without the notes", async () => {
    const req = await requirement("approved");
    const { id, fileId } = await addPaper(manager, req.id, { referenceNumber: "DL-1", issuedOn: addDays(today, -10), expiresOn: addDays(today, 200), notes: "Kept by the HR manager" });
    const row = await paper(id);
    expect(row).toMatchObject({ requirementId: req.id, kind: "demand_letter", fileId, referenceNumber: "DL-1", uploadedByUserId: manager.user.id, expiryAlertedFor: null });
    const [entry] = await auditFor("employer_paper.added", id);
    expect(entry?.metadata).toMatchObject({ requirementId: req.id, kind: "demand_letter", fileId, attestationStatus: "pending" });
    expect(JSON.stringify(entry?.metadata)).not.toContain("HR manager");
  });

  it("refuses viewers, unknown requirements, and files that are not the caller's clean employer_paper upload", async () => {
    const req = await requirement("approved");
    const own = await upload(manager);
    const base = { requirementId: req.id, kind: "power_of_attorney" as const, attestationStatus: "pending" as const };

    await expect(service.addEmployerPaper(viewer, { ...base, fileId: own.id })).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.addEmployerPaper(manager, { ...base, requirementId: randomUUID(), fileId: own.id })).rejects.toMatchObject({ code: "not_found" });

    const other = await makeStaff(["requirements.view", "requirements.manage"]);
    const theirs = await upload(other);
    await expect(service.addEmployerPaper(manager, { ...base, fileId: theirs.id })).rejects.toThrow(/cannot be used here/);
    const invoice = await upload(manager, "invoice");
    await expect(service.addEmployerPaper(manager, { ...base, fileId: invoice.id })).rejects.toThrow(/cannot be used here/);
    const infected = await upload(manager);
    await db.update(s.files).set({ scanStatus: "infected" }).where(eq(s.files.id, infected.id));
    await expect(service.addEmployerPaper(manager, { ...base, fileId: infected.id })).rejects.toThrow(/security check/);

    await service.addEmployerPaper(manager, { ...base, fileId: own.id });
    await expect(service.addEmployerPaper(manager, { ...base, fileId: own.id })).rejects.toMatchObject({ code: "conflict", fieldErrors: { fileId: ["Upload the file again"] } });
    expect(await db.select().from(s.employerPapers).where(eq(s.employerPapers.requirementId, req.id))).toHaveLength(1);
  });

  it("needs a name for Other paper in the form and in the database", async () => {
    const req = await requirement("approved");
    const file = await upload(manager);
    expect(employerPaperCreateSchema.safeParse({ requirementId: req.id, fileId: file.id, kind: "other", attestationStatus: "pending" }).success).toBe(false);
    const error = await db
      .insert(s.employerPapers)
      .values({ requirementId: req.id, fileId: file.id, kind: "other" })
      .then(() => null)
      .catch((e: unknown) => e);
    expect(pgErrorInfo(error)).toMatchObject({ code: "23514", constraint: "employer_papers_other_title_chk" });
  });

  it("edits fields, replaces the file and deletes the paper", async () => {
    const req = await requirement("sourcing");
    const { id, fileId: first } = await addPaper(manager, req.id, { referenceNumber: "DL-2", expiresOn: addDays(today, 90), notes: "Scan of the original" });
    const colleague = await makeStaff(["requirements.view", "requirements.manage"]);
    const second = await upload(colleague);
    const update = employerPaperUpdateSchema.parse({ id, fileId: second.id, kind: "employment_contract", title: "Contract for TIG welders", expiresOn: addDays(today, 365), attestationStatus: "not_required", notes: "Scan of the original" });
    expect(await service.updateEmployerPaper(colleague, update)).toEqual({ requirementId: req.id });

    const row = await paper(id);
    expect(row).toMatchObject({ kind: "employment_contract", title: "Contract for TIG welders", referenceNumber: null, fileId: second.id, uploadedByUserId: colleague.user.id, attestationStatus: "not_required" });
    expect((await fileRow(first)).deletedAt).not.toBeNull();
    expect((await fileRow(second.id)).deletedAt).toBeNull();
    const [updated] = await auditFor("employer_paper.updated", id);
    expect(updated?.metadata).toMatchObject({ previousFileId: first, fileId: second.id });
    expect((updated?.metadata as { changed: string[] }).changed).toEqual(expect.arrayContaining(["kind", "title", "referenceNumber", "expiresOn", "attestationStatus", "file"]));
    expect((updated?.metadata as { changed: string[] }).changed).not.toContain("notes");

    // An edit without a new file keeps the file and its uploader.
    await service.updateEmployerPaper(manager, employerPaperUpdateSchema.parse({ id, kind: "employment_contract", title: "Contract for TIG welders", attestationStatus: "pending" }));
    expect(await paper(id)).toMatchObject({ fileId: second.id, uploadedByUserId: colleague.user.id, expiresOn: null, notes: null });

    await expect(service.deleteEmployerPaper(viewer, id)).rejects.toMatchObject({ code: "forbidden" });
    expect(await service.deleteEmployerPaper(manager, id)).toEqual({ requirementId: req.id });
    expect(await paper(id)).toBeUndefined();
    expect((await fileRow(second.id)).deletedAt).not.toBeNull();
    const [deleted] = await auditFor("employer_paper.deleted", id);
    expect(deleted?.metadata).toMatchObject({ requirementId: req.id, kind: "employment_contract", fileId: second.id });
    expect(JSON.stringify(deleted?.metadata)).not.toContain("Scan of the original");
    await expect(service.deleteEmployerPaper(manager, id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("shows the papers in kind order with scan states, and knows when papers are expected", async () => {
    const req = await requirement("approved");
    const other = await addPaper(manager, req.id, { kind: "other", title: "Visa quota approval" });
    const contract = await addPaper(manager, req.id, { kind: "employment_contract" });
    const letter = await addPaper(manager, req.id, { kind: "demand_letter", expiresOn: addDays(today, 5) });
    const letter2 = await addPaper(manager, req.id, { kind: "demand_letter" });
    await db.update(s.files).set({ scanStatus: "pending" }).where(eq(s.files.id, contract.fileId));
    await db.update(s.files).set({ scanStatus: "infected" }).where(eq(s.files.id, other.fileId));

    const panel = await queries.getEmployerPapersPanel(viewer, req);
    expect(panel.papers.map((p) => p.id)).toEqual([letter.id, letter2.id, contract.id, other.id]);
    const byId = new Map(panel.papers.map((p) => [p.id, p]));
    expect(byId.get(letter.id)).toMatchObject({ scan: "ok", url: `/api/v1/files/${letter.fileId}`, expiry: { state: "expiring", daysLeft: 5 } });
    expect(byId.get(contract.id)).toMatchObject({ scan: "pending", url: null });
    expect(byId.get(other.id)).toMatchObject({ scan: "failed", url: null });
    expect(panel).toMatchObject({ expected: true, countryUnknown: false, warningDays: 30 });
    expect(panel.summary).toMatchObject({ total: 4, missing: ["power_of_attorney"], expiring: 1, soonestDaysLeft: 5 });

    expect(await queries.getEmployerPapersPanel(viewer, await requirement("in_progress", null))).toMatchObject({ expected: false, countryUnknown: true });
    expect(await queries.getEmployerPapersPanel(viewer, await requirement("submitted"))).toMatchObject({ expected: false, countryUnknown: false });
    const outsider = await makeStaff(["candidates.view"]);
    await expect(queries.getEmployerPapersPanel(outsider, req)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("summarises the papers of every requirement on a page", async () => {
    const abroad = await requirement("approved");
    const home = await requirement("approved", "IN");
    const waiting = await requirement("submitted");
    const mixed = await requirement("partially_filled");
    await addPaper(manager, mixed.id, { kind: "demand_letter", expiresOn: addDays(today, 20) });
    await addPaper(manager, mixed.id, { kind: "power_of_attorney", expiresOn: addDays(today, -1) });

    const summaries = await queries.requirementPaperSummaries(viewer, [abroad, home, waiting, mixed]);
    expect(summaries.get(abroad.id)).toMatchObject({ expected: true, total: 0, missing: ["demand_letter", "power_of_attorney", "employment_contract"] });
    expect(summaries.get(home.id)).toMatchObject({ expected: false, missing: [] });
    expect(summaries.get(waiting.id)).toMatchObject({ expected: false, missing: [] });
    expect(summaries.get(mixed.id)).toMatchObject({ expected: true, total: 2, missing: ["employment_contract"], expired: 1, expiring: 1, soonestDaysLeft: 20 });

    await setSetting("employer_papers.expiry_warning_days", 10, null);
    try {
      expect((await queries.requirementPaperSummaries(viewer, [mixed])).get(mixed.id)).toMatchObject({ expired: 1, expiring: 0 });
    } finally {
      await setSetting("employer_papers.expiry_warning_days", 30, null);
    }
    await expect(queries.requirementPaperSummaries(await makeStaff([]), [mixed])).rejects.toMatchObject({ code: "forbidden" });
  });

  it("sends one digest for papers that start to expire or have just expired, once per expiry date", async () => {
    await setSetting("notifications.business_inbox_email", "inbox@vsg-test.invalid", null);
    const soon = await requirement("approved");
    const lapsed = await requirement("on_hold");
    const old = await requirement("approved");
    const quiet = await Promise.all((["cancelled", "closed", "draft"] as const).map((st) => requirement(st)));
    const p1 = await addPaper(manager, soon.id, { referenceNumber: "DL-ALERT", expiresOn: addDays(today, 10), notes: "Do not send this note" });
    const p2 = await addPaper(manager, lapsed.id, { kind: "power_of_attorney", expiresOn: addDays(today, -1) });
    const p3 = await addPaper(manager, old.id, { expiresOn: addDays(today, -40) });
    const quietPapers = await Promise.all(quiet.map((r) => addPaper(manager, r.id, { expiresOn: addDays(today, 5) })));
    const mine = [p1.id, p2.id, p3.id, ...quietPapers.map((q) => q.id)];
    const jobIds = async () => new Set((await db.select({ id: s.backgroundJobs.id }).from(s.backgroundJobs).where(like(s.backgroundJobs.type, "notifications.dispatch%"))).map((j) => j.id));
    const newDigests = async (before: Set<number>) =>
      (await db.select().from(s.backgroundJobs).where(like(s.backgroundJobs.type, "notifications.dispatch%"))).filter(
        (j) => !before.has(j.id) && (j.payload as { event?: string }).event === "employer_papers.expiry_digest",
      );
    const updatedBefore = (await paper(p1.id))!.updatedAt;

    // Switched off: nothing is claimed or sent.
    await setFeatureFlag("ops.employer_papers", false, null);
    try {
      const before = await jobIds();
      expect(await runEmployerPaperExpiryAlerts()).toEqual({ found: 0, expiring: 0, expired: 0, digest: false });
      expect(await newDigests(before)).toHaveLength(0);
      expect((await paper(p1.id))!.expiryAlertedFor).toBeNull();
    } finally {
      await setFeatureFlag("ops.employer_papers", true, null);
    }

    const before = await jobIds();
    const first = await runEmployerPaperExpiryAlerts();
    expect(first.digest).toBe(true);
    expect(first.expiring).toBeGreaterThanOrEqual(1);
    expect(first.expired).toBeGreaterThanOrEqual(1);
    const digests = await newDigests(before);
    const staffJobs = digests.filter((j) => j.type === "notifications.dispatch_staff");
    expect(staffJobs).toHaveLength(1);
    expect(digests.filter((j) => j.type === "notifications.dispatch")).toHaveLength(1);
    const payload = staffJobs[0]!.payload as { permission: string; channels: string[]; data: { items: string; days: number; forStaff: boolean } };
    expect(payload).toMatchObject({ permission: "requirements.manage", channels: ["in_app"], data: { days: 30, forStaff: true } });
    expect(payload.data.items).toContain(`Demand letter (ref DL-ALERT), ${soon.code}, Sample company: expires ${addDays(today, 10)} (in 10 days)`);
    expect(payload.data.items).toContain(`Power of attorney, ${lapsed.code}, Sample company: expired on ${addDays(today, -1)}`);
    for (const code of [old.code, ...quiet.map((r) => r.code)]) expect(payload.data.items).not.toContain(code);
    expect(payload.data.items).not.toContain("Do not send this note");

    const rows = new Map((await db.select().from(s.employerPapers).where(inArray(s.employerPapers.id, mine))).map((r) => [r.id, r]));
    expect(rows.get(p1.id)).toMatchObject({ expiryAlertedFor: addDays(today, 10), expiredAlertedFor: null });
    expect(rows.get(p1.id)!.updatedAt.getTime()).toBe(updatedBefore.getTime());
    expect(rows.get(p2.id)).toMatchObject({ expiryAlertedFor: addDays(today, -1), expiredAlertedFor: addDays(today, -1) });
    for (const id of [p3.id, ...quietPapers.map((q) => q.id)]) expect(rows.get(id)).toMatchObject({ expiryAlertedFor: null, expiredAlertedFor: null });

    // Same day again: nothing new.
    const again = await jobIds();
    expect(await runEmployerPaperExpiryAlerts()).toMatchObject({ expiring: 0, expired: 0, digest: false });
    expect(await newDigests(again)).toHaveLength(0);

    // A new expiry date in the window is watched again.
    await service.updateEmployerPaper(manager, employerPaperUpdateSchema.parse({ id: p1.id, kind: "demand_letter", referenceNumber: "DL-ALERT", expiresOn: addDays(today, 20), attestationStatus: "pending" }));
    const renewed = await jobIds();
    expect(await runEmployerPaperExpiryAlerts()).toMatchObject({ expiring: 1, expired: 0, digest: true });
    const [digest] = (await newDigests(renewed)).filter((j) => j.type === "notifications.dispatch_staff");
    expect((digest!.payload as { link: string; data: { items: string } }).data.items).toContain(`expires ${addDays(today, 20)} (in 20 days)`);
    expect((digest!.payload as { link: string }).link).toBe(`/admin/requirements/${soon.id}`);
  });
});
