import "server-only";

import { randomInt } from "node:crypto";

import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { applications, cvSubmissionDocuments, cvSubmissions, mobilisationChecklistItems, mobilisationRecords, offers, placements, users, workflowStages } from "@/db/schema";
import { nextCode } from "@/lib/codes";
import { ensureCandidateProfile, selfActor, updatePersonalDetails } from "@/modules/candidates/service";
import { personalSchema } from "@/modules/candidates/schemas";
import type { OrgContext, StaffContext } from "@/modules/identity/authz";
import { addCvSubmissionDocument, deleteCvSubmissionDocument } from "@/modules/operations/cv-submission-documents";
import {
  asCandidate,
  asStaff,
  createApplication,
  createOffer,
  issueOffer,
  respondToOffer,
  reviewChecklistItem,
  submitChecklistItem,
  transitionApplication,
  updateMobilisation,
} from "@/modules/recruitment/service";

import { dateOfBirthForAge, e2eEmail, generatePassword, isoDay, loadSessionUser, storeTestPdf, upsertPasswordUser, type SeedLog } from "./e2e-helpers";
import { ensurePublishedJob } from "./e2e-orgs";

/**
 * E2E seed block for the travel documents checklist (e2e/travel-documents.spec.ts). Called from runE2eSeed() after
 * the People Portal block. Local database only (see e2e-guard.ts). Everything is labelled as test data.
 *
 *  - "E2E Travel Worker": an adult (30) who finished onboarding, with a verified test phone number and a profile
 *    passport that expires in about four months, so the short-validity warning shows.
 *  - A dedicated overseas test job (AE). Application → offer by staff → issued → accepted by the worker creates the
 *    placement and the mobilisation with the default checklist; the travel date is set to today + 30 days.
 *  - The employment visa item is sent by staff with a tiny PDF, so the worker has a file they may open.
 *  - A website CV with the worker's phone number at "Visa", with a photo added by staff.
 *
 * Each run puts the state back: the worker's checklist items are reset to pending, the visa item is submitted
 * again if a spec changed it, the CV is back at "Visa" with the photo only.
 */

const WORKER = { local: "travel-worker", name: "E2E Travel Worker" } as const;
const JOB_TITLE = "E2E Travel documents job (test job)";
const CV_SOURCE_PAGE = "e2e-travel-documents";
const OPEN_OFFER_STATUSES = ["draft", "issued"] as const;
const ONBOARDING_STEPS = ["goals", "basics", "skills", "availability", "resume", "visibility"] as const;

/** A 1×1 white PNG (the uploader's "photo" kind expects an image). */
const TEST_PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC", "base64");

/** The worker's test phone number: kept once set; otherwise a random Indian mobile number no other account uses. */
async function ensureVerifiedPhone(userId: string): Promise<string> {
  const [row] = await db.select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1);
  let phone = row?.phone ?? null;
  while (!phone) {
    const candidate = `+919${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`;
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.phone, candidate)).limit(1);
    if (!taken) phone = candidate;
  }
  if (!row?.phoneVerifiedAt || row.phone !== phone) await db.update(users).set({ phone, phoneVerifiedAt: row?.phoneVerifiedAt ?? new Date() }).where(eq(users.id, userId));
  return phone;
}

async function ensureWorker(keptPassword: string | undefined) {
  const email = e2eEmail(WORKER.local);
  const password = keptPassword ?? generatePassword({ email, name: WORKER.name });
  const { id: userId } = await upsertPasswordUser({ email, displayName: WORKER.name, password }, { passwordChanged: !keptPassword });
  const phone = await ensureVerifiedPhone(userId);

  const profile = await ensureCandidateProfile(userId);
  const candidate = await updatePersonalDetails(
    selfActor({ user: await loadSessionUser(userId), candidate: profile }),
    personalSchema.parse({
      legalName: WORKER.name,
      dateOfBirth: profile.dateOfBirth ?? dateOfBirthForAge(30),
      nationalityCode: "IN",
      currentCountryCode: "IN",
      stateRegion: "Andhra Pradesh",
      city: "Visakhapatnam",
      passportStatus: "valid",
      passportExpiry: isoDay(120),
      emigrationCheckStatus: "ecr",
    }),
  );

  // Onboarding finished, so the People Portal opens straight away.
  const [row] = await db.select({ preferences: users.preferences }).from(users).where(eq(users.id, userId)).limit(1);
  const onboarding = (row?.preferences as Record<string, unknown> | undefined)?.talentOnboarding as { finishedAt?: string | null } | undefined;
  if (!onboarding?.finishedAt) {
    const value = JSON.stringify({ talentOnboarding: { goals: ["job"], completed: [...ONBOARDING_STEPS], skipped: [], finishedAt: new Date().toISOString() } });
    await db
      .update(users)
      .set({ preferences: sql`coalesce(${users.preferences}, '{}'::jsonb) || ${value}::jsonb` })
      .where(eq(users.id, userId));
  }
  return { userId, email, password, phone, candidate };
}

/** The worker's application to the test job, its offer accepted, and the resulting mobilisation. */
async function ensureMobilisation(opts: { staff: StaffContext; jobId: string; jobTitle: string; worker: Awaited<ReturnType<typeof ensureWorker>> }) {
  const { staff, worker } = opts;
  const staffActor = asStaff(staff);
  const candidateActor = asCandidate({ user: { id: worker.userId }, candidate: worker.candidate });

  const [existing] = await db
    .select({ id: applications.id })
    .from(applications)
    .where(and(eq(applications.jobId, opts.jobId), eq(applications.candidateId, worker.candidate.id), ne(applications.status, "withdrawn")))
    .limit(1);
  const applicationId = existing?.id ?? (await createApplication(candidateActor, { jobId: opts.jobId, coverLetter: "E2E test application.", answers: {}, consentToShare: true })).id;

  const findMobilisation = async () => {
    const [row] = await db
      .select({ id: mobilisationRecords.id })
      .from(mobilisationRecords)
      .innerJoin(placements, eq(placements.id, mobilisationRecords.placementId))
      .where(eq(placements.applicationId, applicationId))
      .orderBy(desc(mobilisationRecords.createdAt))
      .limit(1);
    return row?.id ?? null;
  };

  let mobilisationId = await findMobilisation();
  if (!mobilisationId) {
    let [offer] = await db
      .select({ id: offers.id, status: offers.status })
      .from(offers)
      .where(and(eq(offers.applicationId, applicationId), inArray(offers.status, [...OPEN_OFFER_STATUSES])))
      .orderBy(desc(offers.createdAt))
      .limit(1);
    if (!offer) {
      const [stage] = await db
        .select({ key: workflowStages.key })
        .from(applications)
        .innerJoin(workflowStages, eq(workflowStages.id, applications.currentStageId))
        .where(eq(applications.id, applicationId))
        .limit(1);
      if (stage?.key !== "selected") await transitionApplication(applicationId, "selected", staffActor);
      const created = await createOffer(staffActor, { applicationId, jobTitle: opts.jobTitle, salaryMinor: 250_000, salaryCurrency: "AED", salaryPeriod: "month", countryCode: "AE" });
      offer = { id: created.id, status: "draft" };
    }
    if (offer.status === "draft") await issueOffer(staffActor, { offerId: offer.id, expiresAt: new Date(Date.now() + 14 * 86_400_000) });
    mobilisationId = (await respondToOffer(candidateActor, { offerId: offer.id, response: "accept" })).mobilisationId ?? (await findMobilisation());
  }
  if (!mobilisationId) throw new Error("E2E seed: the accepted test offer did not start a mobilisation");

  await updateMobilisation(staff, { mobilisationId, travelDate: isoDay(30) });
  return { applicationId, mobilisationId };
}

/** Worker items back to pending; the visa item sent by staff with a test PDF (again, if a spec changed it). */
async function resetChecklist(staff: StaffContext, mobilisationId: string): Promise<void> {
  const items = await db
    .select({ id: mobilisationChecklistItems.id, key: mobilisationChecklistItems.key, status: mobilisationChecklistItems.status, fileId: mobilisationChecklistItems.fileId, party: mobilisationChecklistItems.responsibleParty })
    .from(mobilisationChecklistItems)
    .where(eq(mobilisationChecklistItems.mobilisationId, mobilisationId));
  for (const item of items) {
    if (item.party === "candidate" && item.status !== "pending") await reviewChecklistItem(staff, { itemId: item.id, decision: "pending" });
  }
  const visa = items.find((i) => i.key === "employment_visa");
  if (!visa || (visa.status === "submitted" && visa.fileId)) return;
  if (visa.status !== "pending") await reviewChecklistItem(staff, { itemId: visa.id, decision: "pending" });
  const fileId = await storeTestPdf({ purpose: "mobilisation_document", ownerUserId: staff.user.id, name: "e2e-employment-visa-test.pdf" });
  await submitChecklistItem(asStaff(staff), { itemId: visa.id, fileId });
}

/** The worker's website CV at "Visa" with a photo only (documents a spec added are removed). */
async function ensureTravellingCv(staff: StaffContext, phone: string): Promise<string> {
  let [cv] = await db
    .select({ id: cvSubmissions.id, status: cvSubmissions.status })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.phone, phone), eq(cvSubmissions.sourcePage, CV_SOURCE_PAGE)))
    .orderBy(desc(cvSubmissions.createdAt))
    .limit(1);
  if (!cv) {
    [cv] = await db
      .insert(cvSubmissions)
      .values({
        code: await nextCode("CV"),
        name: WORKER.name,
        phone,
        tradeLabel: "Pipe welder (test)",
        preferredCountryCode: "AE",
        requirementTitle: "E2E travel documents (test requirement)",
        candidateNotes: "E2E test CV. Not a real person.",
        status: "visa",
        statusChangedAt: new Date(),
        consentToContact: true,
        sourcePage: CV_SOURCE_PAGE,
      })
      .returning({ id: cvSubmissions.id, status: cvSubmissions.status });
  }
  const id = cv!.id;
  if (cv!.status !== "visa") await db.update(cvSubmissions).set({ status: "visa", statusChangedAt: new Date() }).where(eq(cvSubmissions.id, id));

  const documents = await db.select({ id: cvSubmissionDocuments.id, kind: cvSubmissionDocuments.kind }).from(cvSubmissionDocuments).where(eq(cvSubmissionDocuments.submissionId, id));
  for (const d of documents) if (d.kind !== "photo") await deleteCvSubmissionDocument(staff, { id: d.id });
  if (!documents.some((d) => d.kind === "photo")) {
    await addCvSubmissionDocument({ kind: "staff", ctx: staff }, { submissionId: id, kind: "photo", upload: { data: new Uint8Array(TEST_PHOTO), name: "e2e-photo-test.png", type: "image/png" } });
  }
  return id;
}

export async function seedTravelDocumentsQa(opts: {
  staff: StaffContext;
  employer: OrgContext<"employer">;
  keptPasswords: Readonly<Record<string, string>>;
  log: SeedLog;
}): Promise<Record<string, string>> {
  const { staff, employer, log } = opts;
  log("Travel documents QA:");
  const job = await ensurePublishedJob(
    employer,
    staff,
    {
      title: JOB_TITLE,
      summary: "Test overseas job for the travel documents checklist specs. Not a real vacancy.",
      descriptionHtml: "<p>Test job. Not a real vacancy.</p>",
      countryCode: "AE",
      city: "Abu Dhabi",
      employmentType: "full_time",
      workMode: "on_site",
      experienceMinYears: "1",
      experienceMaxYears: "10",
      salaryMin: "2000",
      salaryMax: "2800",
      salaryCurrency: "AED",
      salaryPeriod: "month",
      salaryVisible: "on",
      accommodationProvided: "yes",
    },
    log,
  );

  const worker = await ensureWorker(opts.keptPasswords.E2E_TRAVEL_WORKER_PASSWORD);
  const { applicationId, mobilisationId } = await ensureMobilisation({ staff, jobId: job.id, jobTitle: job.title, worker });
  await resetChecklist(staff, mobilisationId);
  const cvId = await ensureTravellingCv(staff, worker.phone);
  log(`  travel worker ${worker.candidate.id} (${worker.email}), mobilisation ${mobilisationId}, CV ${cvId}`);

  return {
    E2E_TRAVEL_WORKER_EMAIL: worker.email,
    E2E_TRAVEL_WORKER_PASSWORD: worker.password,
    E2E_TRAVEL_APPLICATION_ID: applicationId,
    E2E_TRAVEL_MOBILISATION_ID: mobilisationId,
    E2E_TRAVEL_CV_ID: cvId,
  };
}
