import "server-only";

import { and, count, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { candidateCredentials, candidateDocuments, notifications } from "@/db/schema";
import type { ConsentPurpose } from "@/db/schema/_constants";
import type { BookingSlotKind, SlotBookingStatus } from "@/db/schema/bookings";
import type { CandidateVerificationStatus } from "@/db/schema/candidates";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { env } from "@/lib/env";
import type { CandidateSession } from "@/modules/candidates/types";
import { getConsentState } from "@/modules/identity/consent";
import type { MoreRecords } from "@/modules/privacy/export-more";
import { listThreads, unreadThreadCount } from "@/modules/operations/queries";
import { listApplicationsForCandidate } from "@/modules/recruitment/queries";
import { asCandidate } from "@/modules/recruitment/service";
import type { CandidateApplicationListItem } from "@/modules/recruitment/types";

import { listLinkedCvSubmissions, listOwnBookings } from "../../_lib/dashboard-queries";

/**
 * "What we hold" (DPDP Act s.11, right to a summary of personal data): one read of the signed-in person's own records
 * for /talent/privacy/my-data and the JSON download. Scoped to their user id, candidate id and (for website CVs and
 * bookings) their phone number only once it is verified. Never secrets: no identity numbers, no message text, no staff
 * notes, ratings or rejection reasons (applications show the candidate-facing stage only).
 */

export type MyDataSummary = {
  generatedAt: Date;
  account: { displayName: string; email: string | null; phone: string | null; emailVerified: boolean; phoneVerified: boolean; locale: string };
  profile: {
    completeness: number;
    legalNameOnFile: boolean;
    dateOfBirthOnFile: boolean;
    passportOnFile: boolean;
    createdAt: Date;
    updatedAt: Date;
  };
  cvs: {
    /** CV uploaded on the People Portal profile. */
    profileCvUpdatedAt: Date | null;
    hasProfileCv: boolean;
    /** CVs sent through the website or the office, linked by the verified phone number. */
    sent: { code: string; trade: string; status: CvSubmissionStatus; sentAt: Date }[];
    phoneVerified: boolean;
  };
  applications: { total: number; items: { code: string; jobTitle: string; employerName: string; stage: CandidateApplicationListItem["stage"]; submittedAt: Date }[] };
  bookings: { code: string; kind: BookingSlotKind; title: string; date: string; status: SlotBookingStatus }[];
  documents: { id: string; kind: "document" | "credential"; title: string | null; type: string; status: CandidateVerificationStatus; uploadedAt: Date }[];
  consents: { purpose: ConsentPurpose; granted: boolean; at: Date }[];
  messages: { threads: number; unreadThreads: number; lastMessageAt: Date | null; items: { status: string; topic: string; startedAt: Date; lastMessageAt: Date | null }[] };
  notifications: { total: number };
};

/** How many items each list keeps: the page shows short lists, the download everything up to the cap. */
const LIMITS = { page: { list: 10 }, file: { list: 200 } } as const;

function todayIn(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date());
  }
}

export async function buildMyDataSummary(session: CandidateSession, opts: { mode?: "page" | "file" } = {}): Promise<MyDataSummary> {
  const { user, candidate } = session;
  const limit = LIMITS[opts.mode ?? "page"].list;
  const firstPage = { page: 1, pageSize: limit, offset: 0 };
  const threadActor = { kind: "user", user } as const;

  const [cvs, apps, bookings, documents, credentials, consentState, threads, unreadThreads, notificationTotal] = await Promise.all([
    listLinkedCvSubmissions(user, limit),
    listApplicationsForCandidate(asCandidate(session), {}, firstPage),
    listOwnBookings(user, { limit, today: todayIn(env().DEFAULT_TIMEZONE) }),
    db
      .select({ id: candidateDocuments.id, title: candidateDocuments.title, type: candidateDocuments.documentType, status: candidateDocuments.verificationStatus, uploadedAt: candidateDocuments.createdAt })
      .from(candidateDocuments)
      .where(and(eq(candidateDocuments.candidateId, candidate.id), isNull(candidateDocuments.deletedAt)))
      .orderBy(desc(candidateDocuments.createdAt))
      .limit(limit),
    db
      .select({ id: candidateCredentials.id, title: candidateCredentials.name, type: candidateCredentials.credentialType, status: candidateCredentials.verificationStatus, uploadedAt: candidateCredentials.createdAt })
      .from(candidateCredentials)
      .where(and(eq(candidateCredentials.candidateId, candidate.id), isNull(candidateCredentials.deletedAt)))
      .orderBy(desc(candidateCredentials.createdAt))
      .limit(limit),
    getConsentState(user.id),
    listThreads(threadActor, {}, firstPage),
    unreadThreadCount(threadActor),
    db
      .select({ value: count() })
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .then((r) => Number(r[0]?.value ?? 0)),
  ]);

  const phoneVerified = Boolean(user.phone && user.phoneVerifiedAt);
  return {
    generatedAt: new Date(),
    account: { displayName: user.displayName, email: user.email, phone: user.phone, emailVerified: Boolean(user.emailVerifiedAt), phoneVerified, locale: user.locale },
    profile: {
      completeness: candidate.profileCompleteness,
      legalNameOnFile: Boolean(candidate.legalName),
      dateOfBirthOnFile: Boolean(candidate.dateOfBirth),
      passportOnFile: Boolean(candidate.passportNumberEncrypted || candidate.passportExpiry),
      createdAt: candidate.createdAt,
      updatedAt: candidate.updatedAt,
    },
    cvs: {
      hasProfileCv: Boolean(candidate.resumeFileId),
      profileCvUpdatedAt: candidate.resumeFileId ? (candidate.resumeUpdatedAt ?? null) : null,
      sent: cvs.map((c) => ({ code: c.code, trade: c.tradeLabel, status: c.status, sentAt: c.createdAt })),
      phoneVerified,
    },
    applications: {
      total: apps.total,
      items: apps.items.map((a) => ({ code: a.code, jobTitle: a.job.title, employerName: a.job.employerName, stage: a.stage, submittedAt: a.submittedAt })),
    },
    bookings: bookings.items.map((b) => ({ code: b.code, kind: b.slot.kind, title: b.slot.title, date: b.slot.date, status: b.status })),
    documents: [...documents.map((d) => ({ ...d, kind: "document" as const })), ...credentials.map((c) => ({ ...c, kind: "credential" as const }))]
      .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
      .slice(0, limit),
    consents: (Object.entries(consentState) as [ConsentPurpose, { granted: boolean; at: Date }][]).map(([purpose, s]) => ({ purpose, granted: s.granted, at: s.at })).sort((a, b) => b.at.getTime() - a.at.getTime()),
    messages: {
      threads: threads.total,
      unreadThreads,
      lastMessageAt: threads.items[0] ? (threads.items[0].lastMessageAt ?? threads.items[0].createdAt) : null,
      items: threads.items.map((t) => ({ status: t.status, topic: t.contextType, startedAt: t.createdAt, lastMessageAt: t.lastMessageAt })),
    },
    notifications: { total: notificationTotal },
  };
}

/**
 * The summary as plain JSON values for the download (dates as ISO strings). `more` (document requests, interview
 * scores, call-backs, travel steps) is passed only while privacy.download_more is on; without it the file is as before.
 */
export function myDataForFile(summary: MyDataSummary, more?: MoreRecords): Record<string, unknown> {
  return {
    cvs: summary.cvs,
    applications: {
      total: summary.applications.total,
      items: summary.applications.items.map(({ stage, ...a }) => ({ ...a, stage: stage.label })),
    },
    bookings: summary.bookings,
    documents: summary.documents.map((d) => ({ kind: d.kind, title: d.title, type: d.type, status: d.status, uploadedAt: d.uploadedAt })),
    consents: summary.consents,
    messages: { threads: summary.messages.threads, lastMessageAt: summary.messages.lastMessageAt, items: summary.messages.items },
    notifications: summary.notifications,
    ...more,
  };
}
