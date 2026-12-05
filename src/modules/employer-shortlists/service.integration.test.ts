/**
 * Integration tests for shortlist links (staff service, the employer side and the PDF) against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_shortlists
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_shortlists npx vitest run --project integration src/modules/employer-shortlists
 *   node scripts/test-db.mjs vsg_test_shortlists --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");
const STORAGE_DIR = path.resolve(process.env.VSG_TEST_STORAGE_DIR ?? path.join(process.cwd(), "..", "VenkatSaiGlobal-work", "docs-test", "storage-shortlists"));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Employer shortlists (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }
  Object.assign(process.env, { STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: STORAGE_DIR, CLAMAV_HOST: "" });

  const { and, eq, inArray } = await import("drizzle-orm");
  const { PDFDocument } = await import("pdf-lib");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { storeFile } = await import("@/modules/files");
  const { setFeatureFlag } = await import("@/modules/settings");
  const { createUser, seedReferenceData, staffContext, tasksSince } = await import("@/modules/organizations/testing");
  const service = await import("./service");
  const queries = await import("./queries");
  const pub = await import("./public");
  const { loadShortlistView } = await import("./view");
  const { buildShortlistPack } = await import("./pack");
  const { answerSchema, createShortlistSchema, itemUpdateSchema } = await import("./schemas");
  const { formatDate } = await import("@/lib/format");
  const { env } = await import("@/lib/env");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type RequirementStatus = import("@/db/schema/operations").RequirementStatus;

  const DAY = 86_400_000;
  const TOUCHED_FEATURES = ["ops.employer_shortlists", "ops.employer_papers", "ops.employer_watch", "ops.skill_videos"] as const;

  let manager: StaffContext;
  let viewer: StaffContext;
  let countsOnly: StaffContext;
  let owner: StaffContext;

  beforeAll(async () => {
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
    await seedReferenceData();
    for (const key of TOUCHED_FEATURES) await setFeatureFlag(key, true, null);
    manager = staffContext(await createUser({ isStaff: true, displayName: "Shortlist manager" }), ["requirements.view", "recruitment.manage", "candidates.view"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Shortlist viewer" }), ["requirements.view", "candidates.view"]);
    countsOnly = staffContext(await createUser({ isStaff: true, displayName: "Requirements only" }), ["requirements.view"]);
    owner = staffContext(await createUser({ isStaff: true, displayName: "Requirement owner" }), ["requirements.view", "requirements.manage"]);
  });

  afterAll(async () => {
    for (const key of TOUCHED_FEATURES) await setFeatureFlag(key, true, null);
    await pool.end();
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
  });

  // ---------------------------------------------------------------- fixtures
  const unique = () => randomUUID().slice(0, 8).toUpperCase();
  const ip = () => `ip-${randomUUID()}`;

  async function makeOrg(status: "draft" | "verified" = "draft") {
    const [org] = await db
      .insert(s.organizations)
      .values({ type: "employer", name: `Shortlist Contracting ${unique()}`, slug: `shortlist-${randomUUID().slice(0, 12)}`, status, countryCode: "IN" })
      .returning({ id: s.organizations.id, name: s.organizations.name });
    return org!;
  }

  async function makeRequirement(status: RequirementStatus = "approved", opts: { organizationId?: string | null; contactEmail?: string | null } = {}) {
    const organizationId = opts.organizationId === undefined ? (await makeOrg()).id : opts.organizationId;
    const code = `VSG-REQ-S${unique()}`;
    const [row] = await db
      .insert(s.requirementRequests)
      .values({
        code,
        source: "staff_entry",
        title: "Welders for a refinery shutdown",
        contactName: "HR manager",
        contactEmail: opts.contactEmail === undefined ? `hr-${randomUUID().slice(0, 8)}@vsg-test.invalid` : opts.contactEmail,
        contactPhone: "+971500000000",
        totalPositions: 10,
        status,
        countryCode: "SA",
        organizationId,
        organizationName: "Sample company",
        assignedToUserId: owner.user.id,
        submittedAt: status === "draft" ? null : new Date(),
      })
      .returning({ id: s.requirementRequests.id });
    return { id: row!.id, code, organizationId };
  }

  async function setRequirementStatus(id: string, status: RequirementStatus) {
    await db.update(s.requirementRequests).set({ status }).where(eq(s.requirementRequests.id, id));
  }

  async function makeCv(name = `Ravi Kumar ${unique()}`, values: Partial<typeof s.cvSubmissions.$inferInsert> = {}) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-S${unique()}`,
        name,
        phone: `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
        tradeLabel: "TIG welder",
        experienceYears: 8,
        experienceAbroadYears: 6,
        experienceIndiaYears: 2,
        status: "received",
        consentToContact: true,
        ...values,
      })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code, name: s.cvSubmissions.name });
    return row!;
  }

  async function makeProfile(opts: { dateOfBirth?: string | null; legalName?: string } = {}) {
    const user = await createUser({ displayName: "Profile person" });
    const [row] = await db
      .insert(s.candidateProfiles)
      .values({ userId: user.id, legalName: opts.legalName ?? "Suresh Babu Naidu", currentJobTitle: "Pipe fitter", totalExperienceMonths: 50, dateOfBirth: opts.dateOfBirth ?? "1990-01-01" })
      .returning({ id: s.candidateProfiles.id });
    return { id: row!.id, userId: user.id };
  }

  async function newShortlist(requirementId: string, title = "TIG welders, first batch") {
    return service.createShortlist(manager, createShortlistSchema.parse({ requirementId, title }));
  }

  async function items(shortlistId: string) {
    return db.select().from(s.employerShortlistItems).where(eq(s.employerShortlistItems.shortlistId, shortlistId)).orderBy(s.employerShortlistItems.number);
  }

  async function shortlistRow(id: string) {
    const [row] = await db.select().from(s.employerShortlists).where(eq(s.employerShortlists.id, id)).limit(1);
    return row!;
  }

  async function consentAll(shortlistId: string) {
    for (const item of await items(shortlistId)) if (!item.consentAt) await service.confirmConsent(manager, { id: item.id, method: "phone" });
  }

  /** A shared shortlist with `count` CVs (all agreed), and its token. */
  async function sharedShortlist(opts: { count?: number; requirementStatus?: RequirementStatus; contactEmail?: string | null; days?: number } = {}) {
    const req = await makeRequirement(opts.requirementStatus ?? "approved", { contactEmail: opts.contactEmail });
    const { id } = await newShortlist(req.id);
    const cvs = [];
    for (let i = 0; i < (opts.count ?? 2); i++) cvs.push(await makeCv());
    await service.addPeople(manager, { shortlistId: id, people: cvs.map((c) => `cv:${c.id}`) });
    await consentAll(id);
    const shared = await service.shareShortlist(manager, { id, days: opts.days ?? 14, detailLevel: "initials" });
    return { req, id, cvs, url: shared.url, token: tokenOf(shared.url) };
  }

  function tokenOf(url: string): string {
    return decodeURIComponent(url.split("/shortlist/")[1]!);
  }

  async function pdf(sizes: [number, number][]): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    sizes.forEach((size, i) => doc.addPage(size).drawText(`Page ${i + 1}`, { x: 20, y: 20, size: 10 }));
    return doc.save();
  }

  async function upload(purpose: "shortlist_cv" | "cv_submission_document" | "cv_submission" | "employer_paper", sizes: [number, number][], ownerUserId = manager.user.id) {
    return storeFile({ data: await pdf(sizes), originalName: "document.pdf", declaredMimeType: "application/pdf", purpose, ownerUserId, visibility: "private" });
  }

  async function auditRows(action: string, entityId: string) {
    return db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, action), eq(s.auditLogs.entityId, entityId)));
  }

  // ---------------------------------------------------------------- tests
  it("creates a draft shortlist with an SHL code and audits it", async () => {
    const req = await makeRequirement("approved");
    const { id, requirementId } = await newShortlist(req.id);
    expect(requirementId).toBe(req.id);
    const row = await shortlistRow(id);
    expect(row).toMatchObject({ status: "draft", detailLevel: "initials", linkVersion: 0, createdByUserId: manager.user.id });
    expect(row.code).toMatch(/^VSG-SHL-/);
    expect(await auditRows("employer_shortlist.created", id)).toHaveLength(1);

    const closed = await makeRequirement("cancelled");
    await expect(newShortlist(closed.id)).rejects.toMatchObject({ code: "invalid_state" });
    await expect(newShortlist(randomUUID())).rejects.toMatchObject({ code: "not_found" });
  });

  it("adds CVs and profiles, skips duplicates, refuses minors and the 26th person, and never reuses a number", async () => {
    const req = await makeRequirement("sourcing");
    const { id } = await newShortlist(req.id);
    const cv = await makeCv();
    const profile = await makeProfile();
    const added = await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`, `profile:${profile.id}`, `cv:${cv.id}`] });
    expect(added).toMatchObject({ added: 2, skipped: 0 });
    const again = await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`] });
    expect(again).toMatchObject({ added: 0, skipped: 1 });

    const rows = await items(id);
    expect(rows.map((r) => r.number)).toEqual([1, 2]);
    expect(rows[0]).toMatchObject({ cvSubmissionId: cv.id, trade: "TIG welder", experienceSummary: "6 years abroad and 2 years in India", includeDocuments: true, addedByUserId: manager.user.id });
    expect(rows[1]).toMatchObject({ candidateId: profile.id, trade: "Pipe fitter", experienceSummary: "4 years of experience" });

    const minor = await makeProfile({ dateOfBirth: new Date(Date.now() - 15 * 365 * DAY).toISOString().slice(0, 10) });
    await expect(service.addPeople(manager, { shortlistId: id, people: [`profile:${minor.id}`] })).rejects.toThrow(/under 18/);
    await expect(service.addPeople(manager, { shortlistId: id, people: [`cv:${randomUUID()}`] })).rejects.toMatchObject({ code: "not_found" });

    // Numbers are never reused after a removal.
    await service.removeItem(manager, rows[1]!.id);
    const next = await makeCv();
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${next.id}`] });
    expect((await items(id)).map((r) => r.number)).toEqual([1, 3]);

    // Up to 25 people.
    const many = [];
    for (let i = 0; i < 23; i++) many.push(`cv:${(await makeCv()).id}`);
    await service.addPeople(manager, { shortlistId: id, people: many });
    expect(await items(id)).toHaveLength(25);
    const extra = await makeCv();
    await expect(service.addPeople(manager, { shortlistId: id, people: [`cv:${extra.id}`] })).rejects.toThrow(/up to 25 people/);
  });

  it("refuses every write to staff without recruitment.manage", async () => {
    const req = await makeRequirement("approved");
    const { id } = await newShortlist(req.id);
    const cv = await makeCv();
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`] });
    const [item] = await items(id);
    const forbidden = { code: "forbidden" };
    await expect(service.createShortlist(viewer, { requirementId: req.id, title: "Another" })).rejects.toMatchObject(forbidden);
    await expect(service.updateShortlist(viewer, { id, title: "Renamed" })).rejects.toMatchObject(forbidden);
    await expect(service.addPeople(viewer, { shortlistId: id, people: [`cv:${cv.id}`] })).rejects.toMatchObject(forbidden);
    await expect(service.updateItem(viewer, itemUpdateSchema.parse({ id: item!.id, trade: "Welder" }))).rejects.toMatchObject(forbidden);
    await expect(service.confirmConsent(viewer, { id: item!.id, method: "phone" })).rejects.toMatchObject(forbidden);
    await expect(service.setCvCopy(viewer, { id: item!.id, fileId: randomUUID() })).rejects.toMatchObject(forbidden);
    await expect(service.clearCvCopy(viewer, item!.id)).rejects.toMatchObject(forbidden);
    await expect(service.removeItem(viewer, item!.id)).rejects.toMatchObject(forbidden);
    await expect(service.shareShortlist(viewer, { id, days: 14, detailLevel: "initials" })).rejects.toMatchObject(forbidden);
    await expect(service.extendShortlist(viewer, { id, days: 7 })).rejects.toMatchObject(forbidden);
    await expect(service.currentLink(viewer, id)).rejects.toMatchObject(forbidden);
    await expect(service.emailShortlistLink(viewer, id)).rejects.toMatchObject(forbidden);
    await expect(service.stopShortlist(viewer, id)).rejects.toMatchObject(forbidden);
    await expect(service.deleteDraftShortlist(viewer, id)).rejects.toMatchObject(forbidden);
    await expect(service.staffShortlistPack(viewer, { requirementId: req.id, shortlistId: id, number: 1 })).rejects.toMatchObject(forbidden);
    await expect(queries.getShortlistDetail(countsOnly, req.id, id)).rejects.toMatchObject(forbidden);
  });

  it("blocks sharing until everyone agreed, then shares with version 1 and the chosen lifetime", async () => {
    const req = await makeRequirement("approved");
    const { id } = await newShortlist(req.id);
    await expect(service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" })).rejects.toThrow(/at least one person/);
    const cv = await makeCv();
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`] });
    await expect(service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" })).rejects.toThrow(/Candidate 1 agreed/);

    await consentAll(id);
    const [item] = await items(id);
    expect(item).toMatchObject({ consentMethod: "phone", consentByUserId: manager.user.id });
    expect(await db.select().from(s.consentRecords).where(eq(s.consentRecords.contextId, id))).toHaveLength(0);

    const now = new Date();
    const shared = await service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" }, now);
    expect(shared.again).toBe(false);
    const row = await shortlistRow(id);
    expect(row).toMatchObject({ status: "shared", linkVersion: 1, sharedByUserId: manager.user.id });
    expect(row.expiresAt!.getTime()).toBe(Math.floor(now.getTime() / 1000) * 1000 + 14 * DAY);
    const [entry] = await auditRows("employer_shortlist.shared", id);
    expect(JSON.stringify(entry?.metadata)).not.toContain(tokenOf(shared.url));

    // A requirement on hold cannot be shared.
    await setRequirementStatus(req.id, "on_hold");
    await expect(service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" })).rejects.toThrow(/approved and in delivery/);
  });

  it("copies the same link every time, extends it without changing it, and stops every copy", async () => {
    const { id, url, token } = await sharedShortlist();
    expect((await service.currentLink(manager, id)).url).toBe(url);
    expect((await service.currentLink(manager, id)).url).toBe(url);

    const before = (await shortlistRow(id)).expiresAt!;
    const extended = await service.extendShortlist(manager, { id, days: 7 });
    expect(extended.url).toBe(url);
    expect((await shortlistRow(id)).expiresAt!.getTime()).toBe(before.getTime() + 7 * DAY);
    // Never past the token's 90-day cap.
    await service.extendShortlist(manager, { id, days: 90 });
    const capped = await shortlistRow(id);
    expect(capped.expiresAt!.getTime()).toBe(capped.linkIssuedAt!.getTime() + 90 * DAY);
    await expect(service.extendShortlist(manager, { id, days: 7 })).rejects.toThrow(/90-day limit/);

    expect((await pub.resolveShortlistLink(token)).kind).toBe("open");
    await service.stopShortlist(manager, id);
    expect(await pub.resolveShortlistLink(token)).toEqual({ kind: "problem", state: "stopped" });
    await expect(service.currentLink(manager, id)).rejects.toMatchObject({ code: "invalid_state" });
    await expect(service.deleteDraftShortlist(manager, id)).rejects.toThrow(/cannot be deleted/);

    // Share again: a new link works, the old one stays dead.
    const again = await service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" });
    expect(again.again).toBe(true);
    expect((await shortlistRow(id)).linkVersion).toBe(3);
    expect(again.url).not.toBe(url);
    expect(await pub.resolveShortlistLink(token)).toEqual({ kind: "problem", state: "stopped" });
    expect((await pub.resolveShortlistLink(tokenOf(again.url))).kind).toBe("open");
  });

  it("resolves expired, closed, forged and draft links, and refuses changes while the switch is off", async () => {
    const { req, id, token } = await sharedShortlist({ days: 3 });
    expect(await pub.resolveShortlistLink(token, new Date(Date.now() + 4 * DAY))).toEqual({ kind: "problem", state: "expired" });
    // Past the token's own 90-day limit the genuine link still says "expired" (410 for the PDF), not 404.
    const pastCap = new Date(Date.now() + 91 * DAY);
    expect(await pub.resolveShortlistLink(token, pastCap)).toEqual({ kind: "problem", state: "expired" });
    expect(await pub.employerPack(token, 1, { ipHash: ip() }, pastCap)).toEqual({ kind: "gone" });
    expect(await pub.resolveShortlistLink(`${token}x`)).toEqual({ kind: "invalid" });
    expect(await pub.resolveShortlistLink("not-a-token")).toEqual({ kind: "invalid" });

    await setRequirementStatus(req.id, "cancelled");
    expect(await pub.resolveShortlistLink(token)).toEqual({ kind: "problem", state: "closed" });
    await setRequirementStatus(req.id, "approved");

    await setFeatureFlag("ops.employer_shortlists", false, null);
    try {
      await expect(service.stopShortlist(manager, id)).rejects.toMatchObject({ code: "feature_off" });
      await expect(pub.answerShortlist(answerSchema.parse({ token, answers: [{ number: 1, decision: "maybe" }] }), { ipHash: ip() })).rejects.toMatchObject({ code: "feature_off" });
    } finally {
      await setFeatureFlag("ops.employer_shortlists", true, null);
    }

    const draftReq = await makeRequirement("approved");
    const draft = await newShortlist(draftReq.id);
    const { issueShortlistToken } = await import("./tokens");
    expect(await pub.resolveShortlistLink(issueShortlistToken(draft.id, new Date(), 1))).toEqual({ kind: "invalid" });
  });

  it("allows full details only for a trusted employer, and falls back to initials when the trust goes", async () => {
    const req = await makeRequirement("approved");
    const { id } = await newShortlist(req.id);
    const cv = await makeCv("Ravi Kumar Naidu");
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`] });
    await consentAll(id);
    await expect(service.shareShortlist(manager, { id, days: 14, detailLevel: "full" })).rejects.toMatchObject({ code: "validation", fieldErrors: { detailLevel: expect.any(Array) } });

    const file = await upload("employer_paper", [[595, 842]], owner.user.id);
    const [paper] = await db
      .insert(s.employerPapers)
      .values({ requirementId: req.id, kind: "demand_letter", fileId: file.id, expiresOn: new Date(Date.now() + 60 * DAY).toISOString().slice(0, 10) })
      .returning({ id: s.employerPapers.id });
    await service.shareShortlist(manager, { id, days: 14, detailLevel: "full" });
    let view = await loadShortlistView(id);
    expect(view).toMatchObject({ level: "full", trust: { trusted: true, basis: "current_paper" } });
    expect(view!.items[0]!.title).toBe("Candidate 1 · Ravi Kumar Naidu");

    // While the papers switch is off, papers do not count.
    await setFeatureFlag("ops.employer_papers", false, null);
    try {
      expect((await loadShortlistView(id))!.level).toBe("initials");
    } finally {
      await setFeatureFlag("ops.employer_papers", true, null);
    }

    await db.delete(s.employerPapers).where(eq(s.employerPapers.id, paper!.id));
    view = await loadShortlistView(id);
    expect(view).toMatchObject({ level: "initials", shortlist: { storedLevel: "full" } });
    expect(view!.items[0]!.title).toBe("Candidate 1 · R. K. N.");

    // A verified organisation is trusted on its own.
    await db.update(s.organizations).set({ status: "verified" }).where(eq(s.organizations.id, req.organizationId!));
    expect(await loadShortlistView(id)).toMatchObject({ level: "full", trust: { basis: "verified_organization" } });
  });

  it("blocks share, extend, copy and email for an employer marked Do not send", async () => {
    const { req, id } = await sharedShortlist();
    await db.insert(s.employerWatchFlags).values({ organizationId: req.organizationId!, level: "do_not_send", reason: "unpaid_wages", details: "Wages unpaid for two months (shortlist test)" });
    const blocked = { code: "employer_do_not_send" };
    await expect(service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" })).rejects.toMatchObject(blocked);
    await expect(service.extendShortlist(manager, { id, days: 7 })).rejects.toMatchObject(blocked);
    await expect(service.currentLink(manager, id)).rejects.toMatchObject(blocked);
    await expect(service.emailShortlistLink(manager, id)).rejects.toMatchObject(blocked);
  });

  it("hides people without agreement and erased or minor profiles from the employer", async () => {
    const { id } = await sharedShortlist({ count: 1 });
    const later = await makeCv();
    const profile = await makeProfile();
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${later.id}`, `profile:${profile.id}`] });
    let view = await loadShortlistView(id);
    expect(view!.items.map((i) => i.number)).toEqual([1]);

    await consentAll(id);
    view = await loadShortlistView(id);
    expect(view!.items.map((i) => i.number)).toEqual([1, 2, 3]);

    await db.update(s.candidateProfiles).set({ deletedAt: new Date() }).where(eq(s.candidateProfiles.id, profile.id));
    expect((await loadShortlistView(id))!.items.map((i) => i.number)).toEqual([1, 2]);
    const detail = await queries.getShortlistDetail(viewer, (await shortlistRow(id)).requirementId, id);
    expect(detail!.items.find((i) => i.number === 3)?.hidden).toBe(true);
  });

  it("saves the employer's answers, audits and alerts without names or notes, and deduplicates the alert", async () => {
    const { req, id, token } = await sharedShortlist({ count: 2 });
    const startedAt = new Date(Date.now() - 1000);
    const meta = { ipHash: ip() };
    const now = new Date();
    const input = answerSchema.parse({
      token,
      respondentName: "Fatima Ali",
      respondentRole: "Site manager",
      answers: [
        { number: 1, decision: "interview", note: "Strong root pass, call for Monday" },
        { number: 2, decision: "not_suitable" },
      ],
    });
    expect(await pub.answerShortlist(input, meta, now)).toMatchObject({ interview: 1, maybe: 0, notSuitable: 1, open: 0 });

    const rows = await items(id);
    expect(rows[0]).toMatchObject({ decision: "interview", employerNote: "Strong root pass, call for Monday" });
    expect(rows[1]).toMatchObject({ decision: "not_suitable", employerNote: null });
    expect(await shortlistRow(id)).toMatchObject({ respondentName: "Fatima Ali", respondentRole: "Site manager" });
    expect((await shortlistRow(id)).lastAnsweredAt).not.toBeNull();

    const [entry] = await auditRows("employer_shortlist.answered", id);
    expect(entry).toMatchObject({ actorType: "anonymous", actorUserId: null });
    expect(JSON.stringify(entry?.metadata)).not.toContain("root pass");
    const events = await db.select().from(s.employerShortlistEvents).where(and(eq(s.employerShortlistEvents.shortlistId, id), eq(s.employerShortlistEvents.kind, "answered")));
    expect(events).toHaveLength(1);
    expect(events[0]!.ipHash).toBe(meta.ipHash);

    const code = (await shortlistRow(id)).code;
    const mine = (await tasksSince(startedAt, "notifications.dispatch")).filter((t) => t.payload.event === "employer_shortlist.answered" && (t.payload.data as { code?: string }).code === code);
    expect(mine).toHaveLength(1);
    const payload = mine[0]!.payload as { recipients: { userId: string }[]; data: Record<string, unknown>; link: string };
    expect(payload.recipients.map((r) => r.userId).sort()).toEqual([owner.user.id, manager.user.id].sort());
    expect(payload.data).toMatchObject({ interview: 1, notSuitable: 1, open: 0, respondentName: "Fatima Ali", requirementCode: req.code });
    expect(payload.link).toBe(`/admin/requirements/${req.id}/shortlists/${id}`);
    expect(JSON.stringify(payload)).not.toMatch(/root pass|Ravi Kumar/);
    expect(JSON.stringify(payload)).not.toContain(token);

    // Change the answer within ten minutes: saved, but no second alert.
    await pub.answerShortlist(answerSchema.parse({ token, answers: [{ number: 2, decision: "maybe", note: "Ask about his visa" }] }), meta, new Date(now.getTime() + 60_000));
    expect((await items(id))[1]).toMatchObject({ decision: "maybe", employerNote: "Ask about his visa" });
    const after = (await tasksSince(startedAt, "notifications.dispatch")).filter((t) => t.payload.event === "employer_shortlist.answered" && (t.payload.data as { code?: string }).code === code);
    expect(after).toHaveLength(1);

    // Numbers from another shortlist or people without agreement are refused.
    const other = await makeCv();
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${other.id}`] });
    await expect(pub.answerShortlist(answerSchema.parse({ token, answers: [{ number: 3, decision: "interview" }] }), meta)).rejects.toMatchObject({ code: "not_found" });
    await expect(pub.answerShortlist(answerSchema.parse({ token, answers: [{ number: 40, decision: "interview" }] }), meta)).rejects.toMatchObject({ code: "not_found" });
    expect((await items(id))[2]!.decision).toBeNull();

    // A stopped link takes no answers.
    await service.stopShortlist(manager, id);
    await expect(pub.answerShortlist(answerSchema.parse({ token, answers: [{ number: 1, decision: "maybe" }] }), meta)).rejects.toThrow(/no longer works/);
  });

  it("counts an open once per IP hash every 30 minutes and logs a view per person shown", async () => {
    const { id, token, cvs } = await sharedShortlist({ count: 2 });
    const link = await pub.resolveShortlistLink(token);
    if (link.kind !== "open") throw new Error("link should be open");
    const meta = { ipHash: ip() };
    const now = new Date();
    expect(await pub.recordShortlistOpen(link.view, meta, now)).toBe(true);
    expect(await pub.recordShortlistOpen(link.view, meta, new Date(now.getTime() + 10 * 60_000))).toBe(false);
    expect(await pub.recordShortlistOpen(link.view, { ipHash: ip() }, now)).toBe(true);
    expect(await pub.recordShortlistOpen(link.view, meta, new Date(now.getTime() + 31 * 60_000))).toBe(true);

    const opens = await db.select().from(s.employerShortlistEvents).where(and(eq(s.employerShortlistEvents.shortlistId, id), eq(s.employerShortlistEvents.kind, "opened")));
    expect(opens).toHaveLength(3);
    expect((await shortlistRow(id)).lastOpenedAt).not.toBeNull();

    const code = (await shortlistRow(id)).code;
    const logs = await db
      .select()
      .from(s.dataAccessLogs)
      .where(and(eq(s.dataAccessLogs.reason, `Employer shortlist ${code}`), eq(s.dataAccessLogs.accessType, "view")));
    expect(logs).toHaveLength(6);
    expect(new Set(logs.map((l) => l.subjectId))).toEqual(new Set(cvs.map((c) => c.id)));
    expect(logs.every((l) => l.actorUserId === null && l.subjectType === "cv_submission" && l.dataCategory === "profile")).toBe(true);
  });

  it("builds the employer PDF: a profile sheet for initials, the safe CV pack for a trusted employer, never the original CV or passport", async () => {
    const org = await makeOrg("verified");
    const req = await makeRequirement("approved", { organizationId: org.id });
    const { id } = await newShortlist(req.id);

    // The worker's own CV (300x300) and passport page (400x400) must never be in the pack.
    const original = await upload("cv_submission", [[300, 300]]);
    const cv = await makeCv("Ravi Kumar Naidu", { cvFileId: original.id });
    const passport = await upload("cv_submission_document", [[400, 400]]);
    const certificate = await upload("cv_submission_document", [[500, 700]]);
    const pendingCertificate = await upload("cv_submission_document", [[450, 450]]);
    await db.update(s.files).set({ scanStatus: "pending" }).where(eq(s.files.id, pendingCertificate.id));
    await db.insert(s.cvSubmissionDocuments).values([
      { submissionId: cv.id, kind: "passport_first_page", fileId: passport.id },
      { submissionId: cv.id, kind: "certificate", fileId: certificate.id, sortOrder: 0 },
      { submissionId: cv.id, kind: "certificate", fileId: pendingCertificate.id, sortOrder: 1 },
    ]);
    const noCopy = await makeCv();
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`, `cv:${noCopy.id}`] });
    await consentAll(id);
    const [first, second] = await items(id);

    const copy = await upload("shortlist_cv", [
      [612, 792],
      [612, 792],
    ]);
    const someoneElse = staffContext(await createUser({ isStaff: true, displayName: "Other" }), ["requirements.view", "recruitment.manage"]);
    const theirs = await upload("shortlist_cv", [[612, 792]], someoneElse.user.id);
    await expect(service.setCvCopy(manager, { id: first!.id, fileId: theirs.id })).rejects.toThrow(/cannot be used here/);
    await service.setCvCopy(manager, { id: first!.id, fileId: copy.id });

    // Initials: one page, no files.
    await service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" });
    let view = (await loadShortlistView(id))!;
    let pack = await buildShortlistPack({ view, item: view.items[0]!, level: view.level });
    expect(pack).toMatchObject({ pageCount: 1, fileIds: [] });
    expect(pack.filename).toMatch(/^venkat-sai-vsg-shl-\d+-candidate-1-profile\.pdf$/);

    // Full: cover, the two letter-size copy pages, then the clean certificate.
    await service.shareShortlist(manager, { id, days: 14, detailLevel: "full" });
    view = (await loadShortlistView(id))!;
    expect(view.level).toBe("full");
    pack = await buildShortlistPack({ view, item: view.items[0]!, level: view.level });
    expect(pack.pageCount).toBe(4);
    expect(pack.fileIds).toEqual([copy.id, certificate.id]);
    const doc = await PDFDocument.load(pack.bytes);
    const sizes = doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
    expect(sizes).toEqual([
      [595, 842],
      [612, 792],
      [612, 792],
      [500, 700],
    ]);
    expect(sizes).not.toContainEqual([300, 300]);
    expect(sizes).not.toContainEqual([400, 400]);
    expect(sizes).not.toContainEqual([450, 450]);
    expect(doc.getSubject()).toContain(org.name);

    // Without a copy or a resume: cover and a note page.
    const noCopyPack = await buildShortlistPack({ view, item: view.items.find((i) => i.id === second!.id)!, level: view.level });
    expect(noCopyPack).toMatchObject({ pageCount: 2, fileIds: [] });

    // Replacing and removing the copy soft-deletes the old file.
    const replacement = await upload("shortlist_cv", [[612, 792]]);
    await service.setCvCopy(manager, { id: first!.id, fileId: replacement.id });
    const [oldFile] = await db.select().from(s.files).where(eq(s.files.id, copy.id));
    expect(oldFile!.deletedAt).not.toBeNull();
    await service.clearCvCopy(manager, first!.id);
    const [removed] = await db.select().from(s.files).where(eq(s.files.id, replacement.id));
    expect(removed!.deletedAt).not.toBeNull();
  });

  it("serves the employer PDF through the link and logs the download", async () => {
    const { id, token, cvs } = await sharedShortlist({ count: 1 });
    const meta = { ipHash: ip() };
    const result = await pub.employerPack(token, 1, meta);
    expect(result.kind).toBe("ok");
    expect(await pub.employerPack(token, 2, meta)).toEqual({ kind: "not_found" });
    expect(await pub.employerPack(`${token}x`, 1, meta)).toEqual({ kind: "not_found" });

    const downloads = await db.select().from(s.employerShortlistEvents).where(and(eq(s.employerShortlistEvents.shortlistId, id), eq(s.employerShortlistEvents.kind, "pack_downloaded")));
    expect(downloads).toHaveLength(1);
    const code = (await shortlistRow(id)).code;
    const logs = await db.select().from(s.dataAccessLogs).where(and(eq(s.dataAccessLogs.reason, `Employer shortlist ${code}`), eq(s.dataAccessLogs.accessType, "download")));
    expect(logs.map((l) => l.subjectId)).toEqual([cvs[0]!.id]);

    await service.stopShortlist(manager, id);
    expect(await pub.employerPack(token, 1, meta)).toEqual({ kind: "gone" });
  });

  it("emails the link to the requirement contact, at most five times a day", async () => {
    const startedAt = new Date(Date.now() - 1000);
    const { req, id, token } = await sharedShortlist({ count: 2 });
    // A person the employer does not see (an erased profile) is not counted in the email.
    const erased = await makeProfile();
    await service.addPeople(manager, { shortlistId: id, people: [`profile:${erased.id}`] });
    await consentAll(id);
    await db.update(s.candidateProfiles).set({ deletedAt: new Date() }).where(eq(s.candidateProfiles.id, erased.id));
    const [contact] = await db.select({ email: s.requirementRequests.contactEmail }).from(s.requirementRequests).where(eq(s.requirementRequests.id, req.id));
    expect(await service.emailShortlistLink(manager, id)).toMatchObject({ email: contact!.email });

    const jobs = (await tasksSince(startedAt, "notifications.dispatch")).filter((t) => t.payload.event === "employer_shortlist.shared");
    const mine = jobs.filter((t) => (t.payload.data as { requirementCode?: string }).requirementCode === req.code);
    expect(mine).toHaveLength(1);
    const payload = mine[0]!.payload as { recipients: { email: string }[]; data: Record<string, unknown>; link: string; channels: string[] };
    expect(payload.recipients).toEqual([expect.objectContaining({ email: contact!.email })]);
    expect(payload.channels).toEqual(["email"]);
    expect(payload.data).toMatchObject({ candidates: "2 candidates", expiresOn: formatDate((await shortlistRow(id)).expiresAt, { timeZone: env().DEFAULT_TIMEZONE }) });
    expect(payload.link).toBe(`/shortlist/${encodeURIComponent(token)}`);
    const [entry] = await auditRows("employer_shortlist.emailed", id);
    expect(JSON.stringify(entry?.metadata)).not.toContain(contact!.email!);

    for (let i = 0; i < 4; i++) await service.emailShortlistLink(manager, id);
    await expect(service.emailShortlistLink(manager, id)).rejects.toMatchObject({ code: "rate_limited" });

    const noEmail = await sharedShortlist({ contactEmail: null });
    await expect(service.emailShortlistLink(manager, noEmail.id)).rejects.toThrow(/no contact email/);

    // On hold: the link can be neither copied nor emailed (it still works for the employer).
    const held = await sharedShortlist({ count: 1 });
    await setRequirementStatus(held.req.id, "on_hold");
    await expect(service.currentLink(manager, held.id)).rejects.toThrow(/not in delivery/);
    await expect(service.emailShortlistLink(manager, held.id)).rejects.toThrow(/not in delivery/);
    expect((await pub.resolveShortlistLink(held.token)).kind).toBe("open");
  });

  it("keeps contact details the worker typed off a new card, and refuses to share a card that has them", async () => {
    const req = await makeRequirement("approved");
    const { id } = await newShortlist(req.id);
    const cv = await makeCv(undefined, { tradeLabel: "TIG welder call 9876543210" });
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`] });
    const [item] = await items(id);
    expect(item!.trade).toBe("Trade not given");
    await consentAll(id);

    // A card text with an email (written straight to the database) blocks sharing until staff edit it.
    await db.update(s.employerShortlistItems).set({ assessmentNote: "Ask ravi@example.com" }).where(eq(s.employerShortlistItems.id, item!.id));
    await expect(service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" })).rejects.toThrow(/card of Candidate 1/);
    const detail = (await queries.getShortlistDetail(manager, req.id, id))!;
    expect(detail.problems).toEqual(["Remove the phone number or email from the card of Candidate 1 (Edit card)."]);
    // No CV copy and no resume: the full-detail pack holds the "CV on request" note.
    expect(detail.items[0]!.cvFallback).toBe("note");

    await service.updateItem(manager, itemUpdateSchema.parse({ id: item!.id, trade: "TIG welder", includeDocuments: "on" }));
    expect((await service.shareShortlist(manager, { id, days: 14, detailLevel: "initials" })).url).toContain("/shortlist/");
  });

  it("deletes a draft with its CV copies, lists shortlists with names only for candidates.view, and searches CVs for the picker", async () => {
    const req = await makeRequirement("approved");
    const { id } = await newShortlist(req.id);
    const cv = await makeCv(`Picker Person ${unique()}`);
    await service.addPeople(manager, { shortlistId: id, people: [`cv:${cv.id}`] });

    const withNames = await queries.listShortlistsForRequirement(viewer, { id: req.id, status: "approved" });
    expect(withNames[0]!.people[0]).toMatchObject({ number: 1, name: cv.name, consented: false });
    const counts = await queries.listShortlistsForRequirement(countsOnly, { id: req.id, status: "approved" });
    expect(counts[0]!.people[0]).toMatchObject({ number: 1, name: null });

    const exclude = await queries.shortlistPersonKeys(id);
    expect(await queries.searchPickerCvs(manager, cv.name, new Set())).toEqual([expect.objectContaining({ key: `cv:${cv.id}`, code: cv.code })]);
    expect(await queries.searchPickerCvs(manager, cv.name, exclude)).toEqual([]);

    const [item] = await items(id);
    const copy = await upload("shortlist_cv", [[612, 792]]);
    await service.setCvCopy(manager, { id: item!.id, fileId: copy.id });
    await service.deleteDraftShortlist(manager, id);
    expect(await db.select().from(s.employerShortlists).where(eq(s.employerShortlists.id, id))).toHaveLength(0);
    expect(await db.select().from(s.employerShortlistItems).where(eq(s.employerShortlistItems.shortlistId, id))).toHaveLength(0);
    const [file] = await db.select().from(s.files).where(inArray(s.files.id, [copy.id]));
    expect(file!.deletedAt).not.toBeNull();
  });
});
