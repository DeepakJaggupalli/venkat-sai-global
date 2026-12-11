import "server-only";

import { randomInt } from "node:crypto";

import { and, desc, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { cvSubmissionDocuments, cvSubmissions, documentRequestItems, documentRequests, users, whatsappOptOuts } from "@/db/schema";
import { nextCode } from "@/lib/codes";
import { maskPhone } from "@/lib/format";
import { ensureCandidateProfile, selfActor, updatePersonalDetails } from "@/modules/candidates/service";
import { personalSchema } from "@/modules/candidates/schemas";
import { createDocumentRequest } from "@/modules/document-requests/service";
import { createRequestSchema } from "@/modules/document-requests/schemas";
import { softDeleteFile } from "@/modules/files";
import type { StaffContext } from "@/modules/identity/authz";
import { deleteCvSubmissionDocument } from "@/modules/operations/cv-submission-documents";
import { phoneHashOf } from "@/modules/whatsapp-batches/opt-outs";

import { dateOfBirthForAge, e2eEmail, generatePassword, loadSessionUser, upsertPasswordUser, type SeedLog } from "./e2e-helpers";

/**
 * E2E seed block for document request links (e2e/i1-*). Local database only (see e2e-guard.ts). Everything is
 * labelled as test data. Not wired into runE2eSeed() yet: call it from there with the seed's staff context.
 *
 *  - A website CV ("E2E Docs CV") with no documents and an open request for 3 items (passport first page, passport
 *    last page, photo), in English.
 *  - A second website CV whose number asked not to get WhatsApp messages, with an open request (WhatsApp → 409).
 *  - "E2E Docs Worker": an adult (30) People Portal account with a verified test phone and one open request on the
 *    profile (experience letter).
 *
 * Each run puts the state back: earlier requests of these people are deleted (with their never-accepted uploads),
 * documents a spec added to the CV are removed, and fresh requests are made (so links are new too).
 */

const SOURCE_PAGE = "e2e-document-requests";
const CV_NAME = "E2E Docs CV";
const OPTED_OUT_NAME = "E2E Docs Opted Out";
const WORKER = { local: "docs-worker", name: "E2E Docs Worker" } as const;
const ONBOARDING_STEPS = ["goals", "basics", "skills", "availability", "resume", "visibility"] as const;

/** A random Indian mobile number no account or seeded CV uses. */
async function freshPhone(): Promise<string> {
  for (;;) {
    const phone = `+919${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`;
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone)).limit(1);
    const [cv] = await db.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.phone, phone)).limit(1);
    if (!user && !cv) return phone;
  }
}

async function ensureCv(name: string): Promise<{ id: string; phone: string }> {
  const [found] = await db
    .select({ id: cvSubmissions.id, phone: cvSubmissions.phone })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.sourcePage, SOURCE_PAGE), eq(cvSubmissions.name, name)))
    .orderBy(desc(cvSubmissions.createdAt))
    .limit(1);
  if (found) return found;
  const [row] = await db
    .insert(cvSubmissions)
    .values({
      code: await nextCode("CV"),
      name,
      phone: await freshPhone(),
      tradeLabel: "Pipe welder (test)",
      preferredCountryCode: "AE",
      candidateNotes: "E2E test CV. Not a real person.",
      consentToContact: true,
      sourcePage: SOURCE_PAGE,
    })
    .returning({ id: cvSubmissions.id, phone: cvSubmissions.phone });
  return row!;
}

async function ensureWorker(keptPassword: string | undefined) {
  const email = e2eEmail(WORKER.local);
  const password = keptPassword ?? generatePassword({ email, name: WORKER.name });
  const { id: userId } = await upsertPasswordUser({ email, displayName: WORKER.name, password }, { passwordChanged: !keptPassword });
  const [row] = await db.select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt, preferences: users.preferences }).from(users).where(eq(users.id, userId)).limit(1);
  if (!row?.phone || !row.phoneVerifiedAt) await db.update(users).set({ phone: row?.phone ?? (await freshPhone()), phoneVerifiedAt: new Date() }).where(eq(users.id, userId));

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
      emigrationCheckStatus: "ecr",
    }),
  );

  const onboarding = (row?.preferences as Record<string, unknown> | undefined)?.talentOnboarding as { finishedAt?: string | null } | undefined;
  if (!onboarding?.finishedAt) {
    const value = JSON.stringify({ talentOnboarding: { goals: ["job"], completed: [...ONBOARDING_STEPS], skipped: [], finishedAt: new Date().toISOString() } });
    await db
      .update(users)
      .set({ preferences: sql`coalesce(${users.preferences}, '{}'::jsonb) || ${value}::jsonb` })
      .where(eq(users.id, userId));
  }
  return { email, password, candidateId: candidate.id };
}

/** Earlier requests of these people go, with uploads nobody accepted (accepted files belong to the CV or profile). */
async function removeRequests(where: SQL): Promise<void> {
  const rows = await db.select({ id: documentRequests.id }).from(documentRequests).where(where);
  if (!rows.length) return;
  const ids = rows.map((r) => r.id);
  const pending = await db
    .select({ fileId: documentRequestItems.fileId })
    .from(documentRequestItems)
    .where(and(inArray(documentRequestItems.requestId, ids), eq(documentRequestItems.status, "uploaded"), isNotNull(documentRequestItems.fileId)));
  for (const p of pending) if (p.fileId) await softDeleteFile(p.fileId, { actorUserId: null, reason: "E2E seed reset" });
  await db.delete(documentRequests).where(inArray(documentRequests.id, ids));
}

export async function seedDocumentRequestsQa(opts: { staff: StaffContext; keptPasswords: Readonly<Record<string, string>>; log: SeedLog }): Promise<Record<string, string>> {
  const { staff, log } = opts;
  log("Document requests QA:");
  const cv = await ensureCv(CV_NAME);
  const optedOut = await ensureCv(OPTED_OUT_NAME);
  const worker = await ensureWorker(opts.keptPasswords.E2E_DOCREQ_WORKER_PASSWORD);

  await removeRequests(or(inArray(documentRequests.cvSubmissionId, [cv.id, optedOut.id]), eq(documentRequests.candidateId, worker.candidateId))!);
  const documents = await db.select({ id: cvSubmissionDocuments.id }).from(cvSubmissionDocuments).where(eq(cvSubmissionDocuments.submissionId, cv.id));
  for (const d of documents) await deleteCvSubmissionDocument(staff, { id: d.id });
  const hash = phoneHashOf(optedOut.phone);
  if (hash) await db.insert(whatsappOptOuts).values({ phoneHash: hash, phoneMasked: maskPhone(optedOut.phone), scope: "all", reason: "asked" }).onConflictDoNothing();

  const ask = (subjectKind: "cv" | "candidate", subjectId: string, items: { kind: string; title?: string }[]) =>
    createDocumentRequest(staff, createRequestSchema.parse({ subjectKind, subjectId, items, noteToPerson: "E2E test request. Not a real request." }));
  const cvRequest = await ask("cv", cv.id, [{ kind: "passport_first_page" }, { kind: "passport_last_page" }, { kind: "photo" }]);
  const optedOutRequest = await ask("cv", optedOut.id, [{ kind: "photo" }]);
  const workerRequest = await ask("candidate", worker.candidateId, [{ kind: "experience_letter" }]);
  log(`  CV ${cv.id} (${cvRequest.code}), opted-out CV ${optedOut.id} (${optedOutRequest.code}), worker ${worker.candidateId} (${workerRequest.code})`);

  return {
    E2E_DOCREQ_CV_ID: cv.id,
    E2E_DOCREQ_CV_REQUEST_ID: cvRequest.id,
    E2E_DOCREQ_OPTED_OUT_REQUEST_ID: optedOutRequest.id,
    E2E_DOCREQ_WORKER_REQUEST_ID: workerRequest.id,
    E2E_DOCREQ_WORKER_EMAIL: worker.email,
    E2E_DOCREQ_WORKER_PASSWORD: worker.password,
  };
}
