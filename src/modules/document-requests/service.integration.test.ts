/**
 * Integration tests for document request links against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_doc_requests
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_doc_requests npx vitest run --project integration src/modules/document-requests
 *   node scripts/test-db.mjs vsg_test_doc_requests --drop
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");
const STORAGE_DIR = path.resolve(process.env.VSG_TEST_STORAGE_DIR ?? path.join(process.cwd(), "..", "VenkatSaiGlobal-work", "docs-test", "storage-docreq"));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Document requests (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }
  Object.assign(process.env, { STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: STORAGE_DIR, CLAMAV_HOST: "" });

  const { and, eq, inArray } = await import("drizzle-orm");
  const sharp = (await import("sharp")).default;
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createCandidate, createUser, reloadUser, staffContext, tasksSince } = await import("@/modules/organizations/testing");
  const { phoneHashOf } = await import("@/modules/whatsapp-batches/opt-outs");
  const service = await import("./service");
  const queries = await import("./queries");
  const { documentRequestToken, readDocumentRequestToken } = await import("./tokens");
  const { addItemsSchema, createRequestSchema, bulkFromRequirementSchema, reviewSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type SessionUser = import("@/modules/identity/session").SessionUser;

  const DAY = 86_400_000;
  const FLAGS = ["ops.document_requests", "ops.employer_shortlists"] as const;
  const SETTING_KEYS = ["document_requests.link_days", "document_requests.reminder_days", "document_requests.max_reminders", "document_requests.keep_days"];
  // Shared rows this file changes; put back afterwards so other test files see the database as they left it.
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];
  let manager: StaffContext;
  let reviewer: StaffContext;
  let viewer: StaffContext;
  let png: Uint8Array;

  beforeAll(async () => {
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
    await db.insert(s.countries).values({ code: "SA", name: "Saudi Arabia" }).onConflictDoNothing();
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    savedFlags = await db.select().from(s.featureFlags).where(inArray(s.featureFlags.key, [...FLAGS]));
    for (const key of FLAGS) await setFeatureFlag(key, true, null);
    await setSetting("document_requests.link_days", 14, null);
    await setSetting("document_requests.reminder_days", 3, null);
    await setSetting("document_requests.max_reminders", 2, null);
    await setSetting("document_requests.keep_days", 180, null);
    const all = ["candidates.view", "candidates.manage", "candidates.view_documents", "candidates.view_contact", "recruitment.manage", "requirements.view"] as const;
    manager = staffContext(await createUser({ isStaff: true, displayName: "Docs manager" }), [...all]);
    reviewer = staffContext(await createUser({ isStaff: true, displayName: "Docs reviewer" }), ["candidates.view", "candidates.manage"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Docs viewer" }), ["candidates.view"]);
    png = new Uint8Array(await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 200, g: 30, b: 30 } } }).png().toBuffer());
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await db.delete(s.featureFlags).where(inArray(s.featureFlags.key, [...FLAGS]));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await pool.end();
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
  });

  const unique = () => randomUUID().slice(0, 8).toUpperCase();
  const phone = () => `+9196${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const upload = () => ({ data: png, name: "photo.png", type: "image/png" });
  const code = async (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string; message?: string }) => e.code ?? e.message ?? String(e));
  const request = async (id: string) => (await db.select().from(s.documentRequests).where(eq(s.documentRequests.id, id)))[0]!;
  const itemsOf = async (id: string) => db.select().from(s.documentRequestItems).where(eq(s.documentRequestItems.requestId, id)).orderBy(s.documentRequestItems.position);
  const audits = async (id: string) => (await db.select({ action: s.auditLogs.action }).from(s.auditLogs).where(eq(s.auditLogs.entityId, id)).orderBy(s.auditLogs.id)).map((a) => a.action);
  // The token staff send (copy link, WhatsApp) for the request's current version.
  const claimsOf = async (id: string) => {
    const r = await request(id);
    return readDocumentRequestToken(documentRequestToken(r.id, r.linkVersion));
  };

  async function makeCv(p = phone()) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({ code: `VSG-CV-D${unique()}`, name: "Ravi Kumar", phone: p, tradeLabel: "Pipe welder", consentToContact: true })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code, phone: s.cvSubmissions.phone });
    return row!;
  }

  async function account(p: string, verified = true): Promise<{ user: SessionUser; candidateId: string }> {
    const user = await createUser({ displayName: "Ravi Kumar" });
    await db.update(s.users).set({ phone: p, phoneVerifiedAt: verified ? new Date() : null }).where(eq(s.users.id, user.id));
    const { candidateId } = await createCandidate(await reloadUser(user.id));
    await db.update(s.candidateProfiles).set({ dateOfBirth: "1995-05-01" }).where(eq(s.candidateProfiles.id, candidateId));
    return { user: await reloadUser(user.id), candidateId };
  }

  async function session(a: { user: SessionUser; candidateId: string }) {
    const [candidate] = await db.select().from(s.candidateProfiles).where(eq(s.candidateProfiles.id, a.candidateId));
    return { user: a.user, candidate: candidate! };
  }

  const ask = (subject: { kind: "cv" | "candidate"; id: string }, items: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
    service.createDocumentRequest(manager, createRequestSchema.parse({ subjectKind: subject.kind, subjectId: subject.id, items, ...extra }));

  it("asks a CV for documents, then merges a second ask into the same open request", async () => {
    const cv = await makeCv();
    const first = await ask({ kind: "cv", id: cv.id }, [{ kind: "passport_first_page" }, { kind: "passport_last_page" }, { kind: "certificate", title: "ITI welder" }], { language: "te", noteToPerson: "Clear photos please" });
    expect(first).toMatchObject({ merged: false, added: 3 });
    expect(first.code).toMatch(/^VSG-DRQ-\d+$/);
    const row = await request(first.id);
    expect(row).toMatchObject({ status: "open", language: "te", noteToPerson: "Clear photos please", linkVersion: 1, createdByUserId: manager.user.id });
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeGreaterThan(13.9 * DAY);

    const second = await ask({ kind: "cv", id: cv.id }, [{ kind: "photo" }, { kind: "certificate", title: "iti welder" }]);
    expect(second).toMatchObject({ id: first.id, merged: true, added: 1 });
    expect((await itemsOf(first.id)).map((i) => [i.position, i.kind, i.title])).toEqual([
      [1, "passport_first_page", null],
      [2, "passport_last_page", null],
      [3, "certificate", "ITI welder"],
      [4, "photo", null],
    ]);
    expect(await audits(first.id)).toEqual(["document_request.created", "document_request.items_added"]);
    expect(await code(service.createDocumentRequest(viewer, createRequestSchema.parse({ subjectKind: "cv", subjectId: cv.id, items: [{ kind: "photo" }] })))).toBe("forbidden");

    // The page other features link to (newRequestHref) shows the person and the open request new documents join.
    expect(await queries.getPersonToAsk(manager, { kind: "cv", id: cv.id })).toMatchObject({ name: "Ravi Kumar", ref: cv.code, href: `/admin/cv-submissions/${cv.id}`, blocked: null, openCode: first.code });
    expect(await queries.getPersonToAsk(manager, { kind: "cv", id: randomUUID() })).toBeNull();
  });

  it("keeps a link that was already sent working when documents are added later, until the request's new end", async () => {
    const t0 = new Date();
    const cv = await makeCv();
    const made = await service.createDocumentRequest(manager, createRequestSchema.parse({ subjectKind: "cv", subjectId: cv.id, items: [{ kind: "photo" }] }), t0);
    const sentOnDayZero = documentRequestToken(made.id, 1, t0);
    const firstEnd = (await request(made.id)).expiresAt;
    await service.addItems(manager, addItemsSchema.parse({ id: made.id, items: [{ kind: "licence", title: "Forklift" }] }), new Date(t0.getTime() + 10 * DAY));
    const newEnd = (await request(made.id)).expiresAt;
    expect(newEnd.getTime() - firstEnd.getTime()).toBeGreaterThan(9 * DAY);

    // After the first end, before the new one: the page shows the new end and takes uploads.
    const day16 = new Date(t0.getTime() + 16 * DAY);
    const view = await queries.getRequestByToken(sentOnDayZero, day16);
    expect(view).toMatchObject({ requestId: made.id, status: "open" });
    expect(view!.expiresAt.getTime()).toBe(newEnd.getTime());
    const [photo] = await itemsOf(made.id);
    await service.uploadFromLink({ claims: readDocumentRequestToken(sentOnDayZero, day16), itemId: photo!.id, upload: upload(), ipHash: null }, day16);
    expect((await itemsOf(made.id))[0]).toMatchObject({ status: "uploaded" });

    // The request's end is the link's end.
    const afterEnd = new Date(newEnd.getTime() + 1000);
    expect(await queries.getRequestByToken(sentOnDayZero, afterEnd)).toBeNull();
    expect(await code(service.uploadFromLink({ claims: readDocumentRequestToken(sentOnDayZero, afterEnd), itemId: photo!.id, upload: upload(), ipHash: null }, afterEnd))).toBe("link_expired");
  });

  it("refuses minors and tells adult accounts about a request on their profile", async () => {
    const adult = await account(phone());
    const since = new Date(Date.now() - 1000);
    const made = await ask({ kind: "candidate", id: adult.candidateId }, [{ kind: "photo" }]);
    const jobs = (await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "document_request.created");
    expect(jobs.some((j) => (j.payload.data as { code?: string }).code === made.code)).toBe(true);
    const payload = jobs.find((j) => (j.payload.data as { code?: string }).code === made.code)!.payload as { recipients: { userId: string }[]; link: string };
    expect(payload.recipients).toEqual([{ userId: adult.user.id }]);
    expect(payload.link).toBe("/talent/document-requests");

    const minor = await account(phone());
    await db.update(s.candidateProfiles).set({ dateOfBirth: new Date(Date.now() - 15 * 365 * DAY).toISOString().slice(0, 10) }).where(eq(s.candidateProfiles.id, minor.candidateId));
    expect(await code(ask({ kind: "candidate", id: minor.candidateId }, [{ kind: "photo" }]))).toBe("minor");
  });

  it("stops asking a profile that is found to be under 18, or is closed, after it was asked", async () => {
    const later = await account(phone());
    const made = await ask({ kind: "candidate", id: later.candidateId }, [{ kind: "photo" }, { kind: "licence", title: "Crane" }]);
    const [photo, licence] = await itemsOf(made.id);
    await service.uploadFromPortal(await session(later), { requestId: made.id, itemId: licence!.id, upload: upload() });
    const token = documentRequestToken(made.id, 1);
    expect(await queries.getRequestByToken(token)).not.toBeNull();

    // The date of birth is corrected to under 18 (CONVENTIONS 15.6).
    await db.update(s.candidateProfiles).set({ dateOfBirth: new Date(Date.now() - 15 * 365 * DAY).toISOString().slice(0, 10) }).where(eq(s.candidateProfiles.id, later.candidateId));
    expect(await queries.getRequestByToken(token)).toBeNull();
    expect(await code(service.uploadFromLink({ claims: readDocumentRequestToken(token), itemId: photo!.id, upload: upload(), ipHash: null }))).toBe("link_expired");
    expect(await code(service.addItems(manager, addItemsSchema.parse({ id: made.id, items: [{ kind: "certificate", title: "Trade test" }] })))).toBe("minor");
    expect(await code(service.copyLink(manager, made.id))).toBe("minor");
    expect(await code(service.whatsappHref(manager, made.id))).toBe("minor");
    expect(await code(service.reviewItem(manager, reviewSchema.parse({ itemId: licence!.id, decision: "accept" })))).toBe("minor");
    expect(await code(service.reviewItem(manager, reviewSchema.parse({ itemId: licence!.id, decision: "ask_again", reason: "Blurred" })))).toBe("minor");
    expect(await queries.getPersonToAsk(manager, { kind: "candidate", id: later.candidateId })).toMatchObject({ blocked: "minor" });
    // What was sent can still be dropped.
    await service.reviewItem(manager, reviewSchema.parse({ itemId: licence!.id, decision: "not_needed" }));
    expect((await itemsOf(made.id))[1]).toMatchObject({ status: "not_needed", fileId: null });

    const closing = await account(phone());
    const closedReq = await ask({ kind: "candidate", id: closing.candidateId }, [{ kind: "photo" }]);
    await db.update(s.candidateProfiles).set({ deletedAt: new Date() }).where(eq(s.candidateProfiles.id, closing.candidateId));
    expect(await queries.getRequestByToken(documentRequestToken(closedReq.id, 1))).toBeNull();
    expect(await code(service.copyLink(manager, closedReq.id))).toBe("profile_closed");
    expect(await queries.getPersonToAsk(manager, { kind: "candidate", id: closing.candidateId })).toMatchObject({ blocked: "closed", openCode: closedReq.code });

    // The daily task stops both requests, and no new link reopens them.
    const summary = await service.runDocumentRequestsDaily();
    expect(summary.stopped).toBeGreaterThanOrEqual(2);
    for (const id of [made.id, closedReq.id]) expect(await request(id)).toMatchObject({ status: "stopped", closedByUserId: null });
    expect(await audits(made.id)).toContain("document_request.link_stopped");
    expect(await code(service.issueNewLink(manager, made.id))).toBe("minor");
  });

  it("takes uploads through the link only for open items of a working link, replacing an unreviewed file", async () => {
    const cv = await makeCv();
    const made = await ask({ kind: "cv", id: cv.id }, [{ kind: "photo" }, { kind: "licence", title: "Forklift" }]);
    const [photo, licence] = await itemsOf(made.id);
    const claims = await claimsOf(made.id);
    const send = (itemId: string, c = claims) => service.uploadFromLink({ claims: c, itemId, upload: upload(), ipHash: `ip-${unique()}` });

    expect(await code(send(randomUUID()))).toBe("not_found");
    expect(await code(service.uploadFromLink({ claims, itemId: photo!.id, upload: null, ipHash: null }))).toBe("invalid");
    await send(photo!.id);
    const firstFile = (await itemsOf(made.id))[0]!.fileId!;
    await send(photo!.id);
    const after = (await itemsOf(made.id))[0]!;
    expect(after).toMatchObject({ status: "uploaded", uploadCount: 2 });
    expect(after.fileId).not.toBe(firstFile);
    const [old] = await db.select().from(s.files).where(eq(s.files.id, firstFile));
    expect(old!.deletedAt).not.toBeNull();
    expect(old!.purpose).toBe("cv_submission_document");
    expect((await request(made.id)).lastUploadAt).not.toBeNull();

    await service.reviewItem(manager, reviewSchema.parse({ itemId: licence!.id, decision: "not_needed" }));
    expect(await code(send(licence!.id))).toBe("invalid_state");

    // An older version of the link stops when a new link is made; a stopped link stops at once.
    await service.issueNewLink(manager, made.id);
    expect(await code(send(photo!.id, claims))).toBe("link_expired");
    const fresh = await claimsOf(made.id);
    expect(fresh!.version).toBe(2);
    await service.stopLink(manager, made.id);
    expect(await code(send(photo!.id, fresh))).toBe("link_expired");
    expect(await queries.getRequestByToken(documentRequestToken(made.id, 2))).toBeNull();
  });

  it("stops an item after 10 uploads", async () => {
    const cv = await makeCv();
    const made = await ask({ kind: "cv", id: cv.id }, [{ kind: "photo" }]);
    const [item] = await itemsOf(made.id);
    await db.update(s.documentRequestItems).set({ uploadCount: 10 }).where(eq(s.documentRequestItems.id, item!.id));
    expect(await code(service.uploadFromLink({ claims: await claimsOf(made.id), itemId: item!.id, upload: upload(), ipHash: null }))).toBe("limit");
  });

  it("accepts a CV item into the CV documents (single kinds replaced), asks again with a reason, and completes", async () => {
    const cv = await makeCv();
    const made = await ask({ kind: "cv", id: cv.id }, [{ kind: "medical_report" }, { kind: "photo" }, { kind: "certificate", title: "Trade test" }]);
    const [medical, photo, certificate] = await itemsOf(made.id);
    const claims = await claimsOf(made.id);
    for (const item of [medical!, photo!, certificate!]) await service.uploadFromLink({ claims, itemId: item.id, upload: upload(), ipHash: null });

    // Staff without permission to open documents can only mark items as not needed.
    expect(await code(service.reviewItem(reviewer, reviewSchema.parse({ itemId: medical!.id, decision: "accept" })))).toBe("forbidden");
    // Not accepted while the security check has not passed.
    await db.update(s.files).set({ scanStatus: "pending" }).where(eq(s.files.id, (await itemsOf(made.id))[0]!.fileId!));
    expect(await code(service.reviewItem(manager, reviewSchema.parse({ itemId: medical!.id, decision: "accept" })))).toBe("scan_blocked");
    await db.update(s.files).set({ scanStatus: "not_scanned" }).where(eq(s.files.id, (await itemsOf(made.id))[0]!.fileId!));

    // An earlier medical report on the CV is replaced (single kind).
    const earlier = await service.reviewItem(manager, reviewSchema.parse({ itemId: medical!.id, decision: "accept" }));
    expect(earlier).toMatchObject({ status: "accepted", completed: false });
    const docs = await db.select().from(s.cvSubmissionDocuments).where(eq(s.cvSubmissionDocuments.submissionId, cv.id));
    expect(docs.map((d) => d.kind)).toEqual(["medical_report"]);
    expect((await itemsOf(made.id))[0]!.cvSubmissionDocumentId).toBe(docs[0]!.id);

    const askAgain = await service.reviewItem(manager, reviewSchema.parse({ itemId: photo!.id, decision: "ask_again", reason: "The photo is blurred" }));
    expect(askAgain.status).toBe("ask_again");
    const returned = (await itemsOf(made.id))[1]!;
    expect(returned).toMatchObject({ status: "ask_again", fileId: null, askAgainReason: "The photo is blurred" });
    const view = await queries.getRequestByToken(documentRequestToken(made.id, 1));
    expect(view?.items.find((i) => i.id === photo!.id)).toMatchObject({ status: "ask_again", reason: "The photo is blurred" });
    expect(view?.firstName).toBe("Ravi");
    expect(JSON.stringify(view)).not.toContain(cv.phone);

    await service.reviewItem(manager, reviewSchema.parse({ itemId: certificate!.id, decision: "accept" }));
    await service.uploadFromLink({ claims, itemId: photo!.id, upload: upload(), ipHash: null });
    const done = await service.reviewItem(manager, reviewSchema.parse({ itemId: photo!.id, decision: "accept" }));
    expect(done).toMatchObject({ status: "accepted", completed: true });
    expect(await request(made.id)).toMatchObject({ status: "completed", closedByUserId: manager.user.id });
    expect((await db.select().from(s.cvSubmissionDocuments).where(eq(s.cvSubmissionDocuments.submissionId, cv.id))).map((d) => d.kind).sort()).toEqual(["certificate", "medical_report", "photo"]);
    expect(await audits(made.id)).toContain("document_request.completed");
    // A completed request still shows on its link, with nothing more to send, until the link's end.
    const completedEnd = (await request(made.id)).expiresAt;
    expect((await queries.getRequestByToken(documentRequestToken(made.id, 1)))?.status).toBe("completed");
    expect(await queries.getRequestByToken(documentRequestToken(made.id, 1), new Date(completedEnd.getTime() + 1000))).toBeNull();
  });

  it("accepts a profile item as an unverified, not shared profile document and scopes the People Portal", async () => {
    const p = phone();
    const owner = await account(p);
    const made = await ask({ kind: "candidate", id: owner.candidateId }, [{ kind: "experience_letter" }]);
    const ownerSession = await session(owner);
    const [item] = await itemsOf(made.id);

    // Another account sees nothing and cannot upload to it.
    const other = await account(phone());
    const otherSession = await session(other);
    expect(await queries.listRequestsForPortal(otherSession)).toEqual([]);
    expect(await code(service.uploadFromPortal(otherSession, { requestId: made.id, itemId: item!.id, upload: upload() }))).toBe("link_expired");

    expect((await queries.listRequestsForPortal(ownerSession)).map((v) => v.requestId)).toEqual([made.id]);
    await service.uploadFromPortal(ownerSession, { requestId: made.id, itemId: item!.id, upload: upload() });
    const [file] = await db.select().from(s.files).where(eq(s.files.id, (await itemsOf(made.id))[0]!.fileId!));
    expect(file).toMatchObject({ purpose: "candidate_document", ownerUserId: owner.user.id });
    expect(await queries.getPortalHomeSummary(ownerSession)).toEqual({ toSend: 0, checking: 1 });

    const result = await service.reviewItem(manager, reviewSchema.parse({ itemId: item!.id, decision: "accept" }));
    expect(result).toMatchObject({ status: "accepted", completed: true });
    const [doc] = await db.select().from(s.candidateDocuments).where(eq(s.candidateDocuments.candidateId, owner.candidateId));
    expect(doc).toMatchObject({ documentType: "experience_letter", fileId: file!.id, isShareableWithEmployers: false, verificationStatus: "unverified" });
    expect((await itemsOf(made.id))[0]!.candidateDocumentId).toBe(doc!.id);
  });

  it("holds a document that is being accepted: no new upload and no other decision until the hold ends", async () => {
    const owner = await account(phone());
    const made = await ask({ kind: "candidate", id: owner.candidateId }, [{ kind: "photo" }]);
    const [item] = await itemsOf(made.id);
    const claims = await claimsOf(made.id);
    const send = () => service.uploadFromLink({ claims, itemId: item!.id, upload: upload(), ipHash: null });
    await send();
    const fileId = (await itemsOf(made.id))[0]!.fileId!;

    // Someone else is saving it to the profile right now (the hold: reviewedAt on a waiting item).
    await db.update(s.documentRequestItems).set({ reviewedAt: new Date(), reviewedByUserId: reviewer.user.id }).where(eq(s.documentRequestItems.id, item!.id));
    expect(await code(send())).toBe("conflict");
    for (const decision of [{ decision: "not_needed" }, { decision: "ask_again", reason: "Blurred" }, { decision: "accept" }]) {
      expect(await code(service.reviewItem(manager, reviewSchema.parse({ itemId: item!.id, ...decision })))).toBe("conflict");
    }
    expect((await itemsOf(made.id))[0]).toMatchObject({ status: "uploaded", fileId });
    expect(await db.select().from(s.candidateDocuments).where(eq(s.candidateDocuments.candidateId, owner.candidateId))).toHaveLength(0);

    // A hold that ran out (the accept failed without releasing it) no longer blocks.
    await db.update(s.documentRequestItems).set({ reviewedAt: new Date(Date.now() - 3 * 60_000) }).where(eq(s.documentRequestItems.id, item!.id));
    await send();
    expect((await itemsOf(made.id))[0]).toMatchObject({ status: "uploaded", uploadCount: 2, reviewedAt: null });
  });

  it("shows CV requests to the account with the same VERIFIED phone only", async () => {
    const p = phone();
    const cv = await makeCv(p);
    const made = await ask({ kind: "cv", id: cv.id }, [{ kind: "photo" }]);
    const verified = await account(p);
    expect((await queries.listRequestsForPortal(await session(verified))).map((v) => v.requestId)).toEqual([made.id]);
    const q = phone();
    const cv2 = await makeCv(q);
    await ask({ kind: "cv", id: cv2.id }, [{ kind: "photo" }]);
    const unverified = await account(q, false);
    expect(await queries.listRequestsForPortal(await session(unverified))).toEqual([]);
  });

  it("opens WhatsApp with a logged number, refuses opted-out numbers, and counts sends and reminders", async () => {
    const cv = await makeCv();
    const made = await ask({ kind: "cv", id: cv.id }, [{ kind: "photo" }], { language: "hi" });
    expect(await code(service.whatsappHref(reviewer, made.id))).toBe("forbidden");
    const href = await service.whatsappHref(manager, made.id);
    expect(href).toMatch(new RegExp(`^https://wa\\.me/${cv.phone.replace(/\D/g, "")}\\?text=`));
    expect(decodeURIComponent(href)).toContain("/documents/");
    expect(await request(made.id)).toMatchObject({ sentCount: 1, lastSentByUserId: manager.user.id });
    const [log] = await db
      .select()
      .from(s.dataAccessLogs)
      .where(and(eq(s.dataAccessLogs.subjectId, cv.id), eq(s.dataAccessLogs.reason, "Document request: WhatsApp")));
    expect(log).toMatchObject({ actorUserId: manager.user.id, dataCategory: "contact", accessType: "share", subjectType: "cv_submission" });

    await service.whatsappHref(manager, made.id);
    expect(await request(made.id)).toMatchObject({ sentCount: 1, reminderCount: 1 });

    // The list marks a number that asked not to get WhatsApp messages, so staff copy the link instead.
    const listed = async () => (await queries.listRequestsForStaff(manager, { show: "open", q: cv.code, requirementId: null, page: 1 })).items.find((r) => r.id === made.id);
    expect(await listed()).toMatchObject({ optedOut: false });
    await db.insert(s.whatsappOptOuts).values({ phoneHash: phoneHashOf(cv.phone)!, phoneMasked: "+91•••", scope: "all", reason: "asked" });
    expect(await code(service.whatsappHref(manager, made.id))).toBe("opted_out");
    expect(await listed()).toMatchObject({ optedOut: true });
  });

  it("asks the people chosen for interview on a requirement's shortlists", async () => {
    const [req] = await db
      .insert(s.requirementRequests)
      .values({ code: `VSG-REQ-D${unique()}`, source: "staff_entry", title: "Pipe welders", contactName: "HR", contactPhone: "+971500000000", totalPositions: 5, status: "sourcing", countryCode: "SA", submittedAt: new Date() })
      .returning({ id: s.requirementRequests.id });
    const [shortlist] = await db
      .insert(s.employerShortlists)
      .values({ code: `VSG-SHL-D${unique()}`, requirementId: req!.id, title: "First batch" })
      .returning({ id: s.employerShortlists.id });
    const chosen = await makeCv();
    const maybe = await makeCv();
    const minor = await account(phone());
    await db.update(s.candidateProfiles).set({ dateOfBirth: new Date(Date.now() - 16 * 365 * DAY).toISOString().slice(0, 10) }).where(eq(s.candidateProfiles.id, minor.candidateId));
    const already = await makeCv();
    const open = await ask({ kind: "cv", id: already.id }, [{ kind: "photo" }]);
    await db.insert(s.employerShortlistItems).values([
      { shortlistId: shortlist!.id, cvSubmissionId: chosen.id, number: 1, trade: "Pipe welder", decision: "interview", decidedAt: new Date() },
      { shortlistId: shortlist!.id, cvSubmissionId: maybe.id, number: 2, trade: "Pipe welder", decision: "maybe", decidedAt: new Date() },
      { shortlistId: shortlist!.id, candidateId: minor.candidateId, number: 3, trade: "Pipe welder", decision: "interview", decidedAt: new Date() },
      { shortlistId: shortlist!.id, cvSubmissionId: already.id, number: 4, trade: "Pipe welder", decision: "interview", decidedAt: new Date() },
    ]);
    const result = await service.createFromRequirement(manager, bulkFromRequirementSchema.parse({ requirementId: req!.id, items: [{ kind: "passport_first_page" }, { kind: "passport_last_page" }] }));
    expect(result).toEqual({ created: 1, merged: 1, skippedMinor: 1, skippedNoPerson: 0 });
    const tagged = await db.select().from(s.documentRequests).where(eq(s.documentRequests.requirementId, req!.id));
    expect(tagged.map((r) => r.cvSubmissionId).sort()).toEqual([already.id, chosen.id].sort());
    expect(tagged.find((r) => r.cvSubmissionId === already.id)!.id).toBe(open.id);
    expect(await queries.requirementRequestSummary(manager, req!.id)).toMatchObject({ total: 2, open: 2, toSendFirst: 2 });

    await setFeatureFlag("ops.employer_shortlists", false, null);
    try {
      expect(await code(service.createFromRequirement(manager, bulkFromRequirementSchema.parse({ requirementId: req!.id, items: [{ kind: "photo" }] })))).toBe("feature_disabled");
    } finally {
      await setFeatureFlag("ops.employer_shortlists", true, null);
    }
  });

  it("reminds account holders behind many requests without an account, and only after a quiet period", async () => {
    const now = new Date();
    const quietSince = new Date(now.getTime() - 4 * DAY);
    // More quiet open requests without a People Portal account than the task reads at once, all ending sooner.
    const cvs = await db
      .insert(s.cvSubmissions)
      .values(Array.from({ length: 205 }, () => ({ code: `VSG-CV-Q${unique()}`, name: "Website CV", phone: phone(), tradeLabel: "Helper", consentToContact: true })))
      .returning({ id: s.cvSubmissions.id });
    const crowd = await db
      .insert(s.documentRequests)
      .values(cvs.map((cv) => ({ code: `VSG-DRQ-Q${unique()}`, cvSubmissionId: cv.id, expiresAt: new Date(now.getTime() + 2 * DAY), createdAt: quietSince })))
      .returning({ id: s.documentRequests.id });
    await db.insert(s.documentRequestItems).values(crowd.map((r) => ({ requestId: r.id, position: 1, kind: "photo" as const })));
    try {
      const quietFor = async (extra: Partial<typeof s.documentRequests.$inferInsert> = {}) => {
        const holder = await account(phone());
        const made = await ask({ kind: "candidate", id: holder.candidateId }, [{ kind: "photo" }, { kind: "licence", title: "Crane" }]);
        await db
          .update(s.documentRequests)
          .set({ createdAt: quietSince, ...extra })
          .where(eq(s.documentRequests.id, made.id));
        return made.id;
      };
      const due = await quietFor();
      // Something happened within the quiet period: an upload, or a WhatsApp send after an earlier reminder.
      const uploaded = await quietFor({ lastUploadAt: new Date(now.getTime() - DAY) });
      const resent = await quietFor({ lastReminderAt: new Date(now.getTime() - 5 * DAY), reminderCount: 1, lastSentAt: new Date(now.getTime() - DAY), sentCount: 1 });
      // Ends within 12 hours: too late for a reminder.
      const ending = await quietFor({ expiresAt: new Date(now.getTime() + 6 * 3600_000) });

      expect((await service.runDocumentRequestsDaily(now)).reminded).toBeGreaterThanOrEqual(1);
      expect((await request(due)).reminderCount).toBe(1);
      expect((await request(uploaded)).reminderCount).toBe(0);
      expect((await request(resent)).reminderCount).toBe(1);
      expect((await request(ending)).reminderCount).toBe(0);
    } finally {
      await db.delete(s.cvSubmissions).where(inArray(s.cvSubmissions.id, cvs.map((cv) => cv.id)));
    }
  });

  it("runs the daily task: expiry, reminders to accounts up to the maximum, and retention", async () => {
    const now = new Date();
    // Expiry: an open request past its time.
    const cvA = await makeCv();
    const expiring = await ask({ kind: "cv", id: cvA.id }, [{ kind: "photo" }]);
    await db.update(s.documentRequests).set({ expiresAt: new Date(now.getTime() - 1000) }).where(eq(s.documentRequests.id, expiring.id));

    // Reminder: an account holder, quiet for 4 days.
    const holder = await account(phone());
    const quiet = await ask({ kind: "candidate", id: holder.candidateId }, [{ kind: "photo" }]);
    await db.update(s.documentRequests).set({ createdAt: new Date(now.getTime() - 4 * DAY) }).where(eq(s.documentRequests.id, quiet.id));

    // Retention: a closed request past keep_days with one never-accepted upload.
    const cvB = await makeCv();
    const old = await ask({ kind: "cv", id: cvB.id }, [{ kind: "photo" }, { kind: "licence", title: "Crane" }]);
    const [oldPhoto, oldLicence] = await itemsOf(old.id);
    const oldClaims = await claimsOf(old.id);
    await service.uploadFromLink({ claims: oldClaims, itemId: oldPhoto!.id, upload: upload(), ipHash: null });
    await service.uploadFromLink({ claims: oldClaims, itemId: oldLicence!.id, upload: upload(), ipHash: null });
    await service.reviewItem(manager, reviewSchema.parse({ itemId: oldPhoto!.id, decision: "accept" }));
    const acceptedFile = (await itemsOf(old.id))[0]!.fileId!;
    const pendingFile = (await itemsOf(old.id))[1]!.fileId!;
    await service.stopLink(manager, old.id);
    await db.update(s.documentRequests).set({ closedAt: new Date(now.getTime() - 181 * DAY) }).where(eq(s.documentRequests.id, old.id));

    const since = new Date(Date.now() - 1000);
    const summary = await service.runDocumentRequestsDaily(now);
    expect(summary.expired).toBeGreaterThanOrEqual(1);
    expect(summary.reminded).toBeGreaterThanOrEqual(1);
    expect(summary.removed).toBeGreaterThanOrEqual(1);
    expect(await request(expiring.id)).toMatchObject({ status: "expired", closedByUserId: null });
    expect(await request(quiet.id)).toMatchObject({ reminderCount: 1 });
    const reminders = (await tasksSince(since, "notifications.dispatch")).filter((t) => t.payload.event === "document_request.reminder" && (t.payload.data as { code?: string }).code === quiet.code);
    expect(reminders).toHaveLength(1);
    expect(await db.select().from(s.documentRequests).where(eq(s.documentRequests.id, old.id))).toHaveLength(0);
    const files = await db.select({ id: s.files.id, deletedAt: s.files.deletedAt }).from(s.files).where(inArray(s.files.id, [acceptedFile, pendingFile]));
    expect(files.find((f) => f.id === acceptedFile)!.deletedAt).toBeNull();
    expect(files.find((f) => f.id === pendingFile)!.deletedAt).not.toBeNull();

    // A second run the same day reminds nobody again (quiet period starts again); at the maximum nobody is reminded.
    expect((await service.runDocumentRequestsDaily(now)).reminded).toBe(0);
    await db.update(s.documentRequests).set({ lastReminderAt: new Date(now.getTime() - 4 * DAY), reminderCount: 2 }).where(eq(s.documentRequests.id, quiet.id));
    await service.runDocumentRequestsDaily(now);
    expect((await request(quiet.id)).reminderCount).toBe(2);

    // An expired request can get a new link while something is still to send.
    await service.issueNewLink(manager, expiring.id);
    expect(await request(expiring.id)).toMatchObject({ status: "open", linkVersion: 2, closedAt: null });
  });
});
