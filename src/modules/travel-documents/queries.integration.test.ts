/**
 * Travel documents read model (People Portal /talent/travel and the home card) and the staff notification when a
 * worker sends a travel document, against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_travel_docs
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_travel_docs npx vitest run --project integration src/modules/travel-documents
 *   node scripts/test-db.mjs vsg_test_travel_docs --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

describe.skipIf(!enabled)("travel documents (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { eq, sql } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { EMPLOYER_PERMISSIONS, PLATFORM_PERMISSIONS } = await import("@/config/permissions");
  const { createFileRow, createOrganization, createTestUser, orgContext, staffContext } = await import("@/modules/candidates/test-fixtures");
  const { readCvDocumentUploadToken } = await import("@/modules/operations/cv-document-tokens");
  const { seedDefaultWorkflow } = await import("@/modules/recruitment/seed");
  const svc = await import("@/modules/recruitment/service");
  const { getCvTravelFileForStaff, getTravelHomeSummary, getTravelOverview } = await import("./queries");
  const { cvTravelFile, travelProgress } = await import("./rules");

  type SessionUser = import("@/modules/identity/session").SessionUser;
  type CandidateSession = import("@/modules/candidates/types").CandidateSession;

  const run = randomUUID().slice(0, 8);
  const runNumber = Number.parseInt(run.slice(0, 6), 16);
  const DAY = 86_400_000;
  let seq = 0;

  await db.insert(s.currencies).values([{ code: "AED", name: "UAE dirham", symbol: "AED", minorUnits: 2 }]).onConflictDoNothing();
  await db.insert(s.countries).values([{ code: "IN", name: "India" }, { code: "AE", name: "United Arab Emirates" }]).onConflictDoNothing();
  await seedDefaultWorkflow();

  const staffCtx = await staffContext(...PLATFORM_PERMISSIONS.map((p) => p.key));
  const staff = svc.asStaff(staffCtx);
  const employerOrg = await createOrganization("employer", { name: `Travel Employer ${run}` });
  const employer = svc.asEmployer(await orgContext("employer", employerOrg, EMPLOYER_PERMISSIONS.map((p) => p.key)));

  /** A worker with a candidate profile; `phone` is stored, `verified` marks it verified. */
  async function makeWorker(name: string, phone: { number: string; verified: boolean } | null = null): Promise<CandidateSession> {
    const user: SessionUser = await createTestUser({ name });
    if (phone) {
      const phoneVerifiedAt = phone.verified ? new Date() : null;
      await db.update(s.users).set({ phone: phone.number, phoneVerifiedAt }).where(eq(s.users.id, user.id));
      Object.assign(user, { phone: phone.number, phoneVerifiedAt });
    }
    const [candidate] = await db.insert(s.candidateProfiles).values({ userId: user.id, headline: `${name} — welder`, visibility: "public_to_employers", emigrationCheckStatus: "ecr" }).returning();
    return { user, candidate: candidate! };
  }

  /** Apply → selected → offer issued and accepted: an overseas placement with its mobilisation and default checklist. */
  async function mobilise(worker: CandidateSession) {
    seq += 1;
    const [job] = await db
      .insert(s.jobs)
      .values({ code: `VSG-JOB-TD${run}${seq}`, slug: `travel-welder-${run}-${seq}`, title: `Pipe Welder ${seq}`, status: "published", publishedAt: new Date(), countryCode: "AE", isOverseas: true, organizationId: employerOrg.id })
      .returning();
    const actor = svc.asCandidate(worker);
    const app = await svc.createApplication(actor, { jobId: job!.id, consentToShare: true });
    await svc.transitionApplication(app.id, "selected", staff);
    const offer = await svc.createOffer(employer, { applicationId: app.id, jobTitle: job!.title, salaryMinor: 250000, salaryCurrency: "AED", salaryPeriod: "month", countryCode: "AE" });
    await svc.issueOffer(employer, { offerId: offer.id, expiresAt: new Date(Date.now() + 7 * DAY) });
    const accepted = await svc.respondToOffer(actor, { offerId: offer.id, response: "accept" });
    const mobilisationId = accepted.mobilisationId!;
    const items = await db.select().from(s.mobilisationChecklistItems).where(eq(s.mobilisationChecklistItems.mobilisationId, mobilisationId));
    const item = (key: string) => items.find((i) => i.key === key)!;
    return { applicationId: app.id, mobilisationId, item };
  }

  const setStatus = (mobilisationId: string, status: (typeof s.mobilisationRecords.$inferInsert)["status"]) =>
    db.update(s.mobilisationRecords).set({ status }).where(eq(s.mobilisationRecords.id, mobilisationId));

  async function submittedNotifications(itemId: string) {
    const rows = await db.execute<{ type: string; payload: Record<string, unknown> }>(
      sql`select type, payload from background_jobs where type like 'notifications.%' and payload->>'event' = 'mobilisation.document_submitted' and dedupe_key like ${`%${itemId}%`}`,
    );
    return rows.rows;
  }

  let cvSeq = 0;
  async function makeCv(phone: string, status: (typeof s.cvSubmissions.$inferInsert)["status"], values: Partial<typeof s.cvSubmissions.$inferInsert> = {}) {
    cvSeq += 1;
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({ code: `VSG-CV-T${run}${cvSeq}`, name: "Website Applicant", phone, tradeLabel: "Pipe welder", consentToContact: true, status, preferredCountryCode: "AE", ...values })
      .returning();
    return row!;
  }

  async function addCvDocument(submissionId: string, kind: (typeof s.cvSubmissionDocuments.$inferInsert)["kind"], file: { deleted?: boolean; infected?: boolean } = {}) {
    const row = await createFileRow(staffCtx.user.id, "cv_submission_document");
    if (file.deleted || file.infected) await db.update(s.files).set({ deletedAt: file.deleted ? new Date() : null, scanStatus: file.infected ? "infected" : "clean" }).where(eq(s.files.id, row.id));
    await db.insert(s.cvSubmissionDocuments).values({ submissionId, kind, fileId: row.id });
  }

  // ---------------------------------------------------------------- fixtures
  const ashaPhone = `+9197${String(runNumber % 100_000_000).padStart(8, "0")}`;
  const asha = await makeWorker("Asha Travel", { number: ashaPhone, verified: true });
  const ravi = await makeWorker("Ravi Travel");
  const nobody = await makeWorker("Nobody Travel");

  const trip = await mobilise(asha);
  const departed = await mobilise(asha);
  const closed = await mobilise(asha);
  const raviTrip = await mobilise(ravi);

  await db.update(s.mobilisationRecords).set({ travelDate: "2030-01-05", coordinatorUserId: staffCtx.user.id }).where(eq(s.mobilisationRecords.id, trip.mobilisationId));
  await setStatus(departed.mobilisationId, "departed");
  await svc.addChecklistItem(staffCtx, { mobilisationId: trip.mobilisationId, item: "Internal reference check", responsibleParty: "venkat_sai", isCandidateVisible: false });
  await db.update(s.mobilisationChecklistItems).set({ notes: `Staff only note ${run}` }).where(eq(s.mobilisationChecklistItems.id, trip.item("employment_visa").id));

  // Worker sends the passport; staff upload the visa for the worker; a stranger's file is attached by mistake.
  const passportFile = await createFileRow(asha.user.id, "mobilisation_document");
  await svc.submitChecklistItem(svc.asCandidate(asha), { itemId: trip.item("passport_validity").id, fileId: passportFile.id });
  const visaFile = await createFileRow(staffCtx.user.id, "mobilisation_document");
  await svc.submitChecklistItem(staff, { itemId: trip.item("employment_visa").id, fileId: visaFile.id });
  const strangerFile = await createFileRow(ravi.user.id, "mobilisation_document");
  await db.update(s.mobilisationChecklistItems).set({ fileId: strangerFile.id }).where(eq(s.mobilisationChecklistItems.id, trip.item("medical_fitness").id));
  // Ravi's mobilisation has no coordinator.
  const raviPassport = await createFileRow(ravi.user.id, "mobilisation_document");
  await svc.submitChecklistItem(svc.asCandidate(ravi), { itemId: raviTrip.item("passport_validity").id, fileId: raviPassport.id });

  // Website CVs: Asha's at Visa (photo usable; cover deleted; first page infected), Asha's still at Received, and a
  // stranger's at Visa.
  const ashaCv = await makeCv(ashaPhone, "visa", { passportExpiry: "2031-03-01", requirementTitle: "Welders for Dubai" });
  await addCvDocument(ashaCv.id, "photo");
  await addCvDocument(ashaCv.id, "passport_cover", { deleted: true });
  await addCvDocument(ashaCv.id, "passport_first_page", { infected: true });
  await addCvDocument(ashaCv.id, "certificate");
  const receivedCv = await makeCv(ashaPhone, "received");
  const strangerCv = await makeCv(`+9196${String(runNumber % 100_000_000).padStart(8, "0")}`, "visa");

  // Profile documents.
  const docFile = async () => (await createFileRow(asha.user.id, "candidate_document")).id;
  const [passportDoc] = await db
    .insert(s.candidateDocuments)
    .values({ candidateId: asha.candidate.id, documentType: "passport", fileId: await docFile(), expiresAt: "2031-03-01", verificationStatus: "verified" })
    .returning();
  await db.insert(s.candidateDocuments).values([
    { candidateId: asha.candidate.id, documentType: "resume", fileId: await docFile() },
    { candidateId: asha.candidate.id, documentType: "visa", fileId: await docFile(), deletedAt: new Date() },
    { candidateId: ravi.candidate.id, documentType: "passport", fileId: (await createFileRow(ravi.user.id, "candidate_document")).id },
  ]);

  afterAll(async () => {
    await pool.end();
  });

  // ---------------------------------------------------------------- mobilisations
  it("shows the worker's own open trips, soonest travel first, without completed or cancelled ones", async () => {
    await setStatus(closed.mobilisationId, "completed");
    let overview = await getTravelOverview(asha, { uploadTokens: false });
    expect(overview.mobilisations.map((m) => m.mobilisation.id)).toEqual([trip.mobilisationId, departed.mobilisationId]);
    await setStatus(closed.mobilisationId, "cancelled");
    overview = await getTravelOverview(asha, { uploadTokens: false });
    expect(overview.mobilisations.map((m) => m.mobilisation.id)).toEqual([trip.mobilisationId, departed.mobilisationId]);

    const [first] = overview.mobilisations;
    expect(first).toMatchObject({ applicationId: trip.applicationId, jobTitle: "Pipe Welder 1", employerName: expect.any(String), destinationCountryCode: "AE" });
    expect(first!.mobilisation).toMatchObject({ status: "not_started", travelDate: "2030-01-05" });

    const raviOverview = await getTravelOverview(ravi, { uploadTokens: false });
    expect(raviOverview.mobilisations.map((m) => m.mobilisation.id)).toEqual([raviTrip.mobilisationId]);
    expect((await getTravelOverview(nobody, { uploadTokens: false })).mobilisations).toEqual([]);
  });

  it("shows candidate-visible items only, never staff notes, and only files the worker may open", async () => {
    const { mobilisations } = await getTravelOverview(asha, { uploadTokens: false });
    const journey = mobilisations.find((m) => m.mobilisation.id === trip.mobilisationId)!;
    expect(journey.mobilisation.checklist).toHaveLength(8);
    expect(journey.mobilisation.checklist.some((i) => i.item === "Internal reference check")).toBe(false);
    const json = JSON.stringify(journey);
    expect(json).not.toContain(`Staff only note ${run}`);
    expect(json).not.toMatch(/"notes"|visaNumber/);

    expect(journey.mobilisation.checklist.find((i) => i.key === "passport_validity")).toMatchObject({ status: "submitted", fileId: passportFile.id });
    expect(Object.keys(journey.files).sort()).toEqual([passportFile.id, visaFile.id].sort());
    expect(journey.files[visaFile.id]).toMatchObject({ id: visaFile.id, name: visaFile.originalName });
    expect(journey.files[strangerFile.id]).toBeUndefined();
  });

  // ---------------------------------------------------------------- website CVs
  it("links website CVs at Selected to Ticket only through the verified phone number, counting usable documents only", async () => {
    const overview = await getTravelOverview(asha, { uploadTokens: false });
    expect(overview.phoneVerified).toBe(true);
    expect(overview.cvs.map((c) => c.id)).toEqual([ashaCv.id]);
    expect(overview.cvs.map((c) => c.id)).not.toContain(receivedCv.id);
    expect(overview.cvs.map((c) => c.id)).not.toContain(strangerCv.id);
    const [cv] = overview.cvs;
    expect(cv).toMatchObject({ code: ashaCv.code, status: "visa", countryCode: "AE", passportExpiry: "2031-03-01", requirementTitle: "Welders for Dubai", uploadToken: null });
    expect(cv!.documents.map((d) => d.kind).sort()).toEqual(["certificate", "photo"]);
    expect(cv!.documents.every((d) => d.receivedAt instanceof Date)).toBe(true);
    expect(JSON.stringify(cv)).not.toMatch(/fileId|originalName|document\.pdf/);

    const unverified = await makeWorker("Unverified Travel", { number: `+9195${String(runNumber % 100_000_000).padStart(8, "0")}`, verified: false });
    await makeCv(unverified.user.phone!, "ticket");
    const hiddenOverview = await getTravelOverview(unverified, { uploadTokens: true });
    expect(hiddenOverview).toMatchObject({ phoneVerified: false, cvs: [] });
  });

  it("signs a short-lived upload token for the worker's own CV only when uploads are on", async () => {
    const { cvs } = await getTravelOverview(asha, { uploadTokens: true });
    const token = cvs[0]!.uploadToken;
    expect(token).toBeTruthy();
    const claims = readCvDocumentUploadToken(token);
    expect(claims?.submissionId).toBe(ashaCv.id);
    expect(claims!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(2 * 3_600_000 + 5_000);
  });

  // ---------------------------------------------------------------- profile documents
  it("lists the worker's own travel-related profile documents, not deleted ones", async () => {
    const { profileDocuments } = await getTravelOverview(asha, { uploadTokens: false });
    expect(profileDocuments).toEqual([{ id: passportDoc!.id, type: "passport", title: null, status: "verified", expiresOn: "2031-03-01" }]);
  });

  // ---------------------------------------------------------------- home card
  it("sums the trips still being prepared for the home card", async () => {
    expect(await getTravelHomeSummary(nobody)).toBeNull();

    const { mobilisations } = await getTravelOverview(asha, { uploadTokens: false });
    const preparing = travelProgress(mobilisations.find((m) => m.mobilisation.id === trip.mobilisationId)!.mobilisation.checklist);
    // The CV has a photo only: three passport pages still needed.
    expect(await getTravelHomeSummary(asha)).toEqual({ yourTurn: preparing.yourTurn + 3, done: preparing.done + 1, total: preparing.total + 4, journeys: 2 });
    expect(preparing.total).toBe(mobilisations.find((m) => m.mobilisation.id === trip.mobilisationId)!.mobilisation.checklist.filter((i) => i.isRequired).length);

    await setStatus(trip.mobilisationId, "departed");
    expect(await getTravelHomeSummary(asha)).toEqual({ yourTurn: 3, done: 1, total: 4, journeys: 1 });
    await setStatus(trip.mobilisationId, "not_started");
  });

  // ---------------------------------------------------------------- staff notification
  it("tells the coordinator, else the mobilisation team, when a worker sends a document; not when staff do", async () => {
    const toCoordinator = await submittedNotifications(trip.item("passport_validity").id);
    expect(toCoordinator).toHaveLength(1);
    expect(toCoordinator[0]!.type).toBe("notifications.dispatch");
    expect(JSON.stringify(toCoordinator[0]!.payload.recipients)).toContain(staffCtx.user.id);
    expect(toCoordinator[0]!.payload.data).toMatchObject({ item: "Passport valid for travel", jobTitle: "Pipe Welder 1", by: "worker" });
    expect(JSON.stringify(toCoordinator[0]!.payload)).not.toMatch(/Asha|document\.pdf|\+91/);

    const toTeam = await submittedNotifications(raviTrip.item("passport_validity").id);
    expect(toTeam).toHaveLength(1);
    expect(toTeam[0]!).toMatchObject({ type: "notifications.dispatch_staff", payload: { permission: "recruitment.mobilisation" } });

    expect(await submittedNotifications(trip.item("employment_visa").id)).toEqual([]);
  });

  it("refuses a worker's send on an item Venkat Sai arranges and keeps the copy staff shared", async () => {
    const visaItem = trip.item("employment_visa");
    const ownFile = await createFileRow(asha.user.id, "mobilisation_document");
    await expect(svc.submitChecklistItem(svc.asCandidate(asha), { itemId: visaItem.id, fileId: ownFile.id })).rejects.toMatchObject({ code: "not_your_item" });
    const [row] = await db.select().from(s.mobilisationChecklistItems).where(eq(s.mobilisationChecklistItems.id, visaItem.id));
    expect(row).toMatchObject({ status: "submitted", fileId: visaFile.id });
    expect(await submittedNotifications(visaItem.id)).toEqual([]);
  });

  it("tells staff again when the worker re-sends a returned item within the hour; re-sends while waiting at most hourly", async () => {
    // Date only (timers stay real): mid-hour, so the hourly bucket cannot roll over during the test.
    vi.useFakeTimers({ toFake: ["Date"], now: Math.floor(Date.now() / 3_600_000) * 3_600_000 + 1_800_000 });
    try {
      const pdot = raviTrip.item("pre_departure_orientation");
      const worker = svc.asCandidate(ravi);
      await svc.submitChecklistItem(worker, { itemId: pdot.id });
      expect(await submittedNotifications(pdot.id)).toHaveLength(1);
      await svc.reviewChecklistItem(staffCtx, { itemId: pdot.id, decision: "rejected", rejectionReason: "Please attend the session first." });
      await svc.submitChecklistItem(worker, { itemId: pdot.id });
      expect(await submittedNotifications(pdot.id)).toHaveLength(2);
      await svc.submitChecklistItem(worker, { itemId: pdot.id });
      await svc.submitChecklistItem(worker, { itemId: pdot.id });
      expect(await submittedNotifications(pdot.id)).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts the staff travel file with the worker's rule: a deleted or quarantined upload is never received", async () => {
    const file = await getCvTravelFileForStaff(staffCtx, ashaCv.id);
    expect(file).toMatchObject({ done: 1, total: 4, complete: false });
    expect(file.required.filter((r) => r.received).map((r) => r.kind)).toEqual(["photo"]);
    expect(file.helpful).toEqual([
      { kind: "certificate", count: 1 },
      { kind: "licence", count: 0 },
    ]);
    const { cvs } = await getTravelOverview(asha, { uploadTokens: false });
    expect(cvTravelFile(cvs[0]!.documents)).toEqual(file);

    await expect(getCvTravelFileForStaff(await staffContext("recruitment.view"), ashaCv.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("never shows another worker's trip or files", async () => {
    const json = JSON.stringify(await getTravelOverview(asha, { uploadTokens: false }));
    expect(json).not.toContain(raviTrip.mobilisationId);
    expect(json).not.toContain(raviPassport.id);
  });
});
