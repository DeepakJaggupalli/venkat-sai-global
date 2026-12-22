import "server-only";

import { eq, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

import {
  callbackRequests,
  campusDriveSignups,
  cvSubmissionDocuments,
  cvTravelSteps,
  documentRequests,
  employerFeedback,
  employerShortlistItems,
  employerWatchAllowances,
  employerWatchFlags,
  helpRequests,
  qrCampaignResults,
  referralAttributions,
  referralPayouts,
  resumeRequests,
  skillVideos,
  tasks,
  whatsappBatchRecipients,
  workerCheckins,
  workerContractChecks,
  workerFamilyContacts,
  workerReturns,
  workerReviewRequests,
  workerReviews,
  workerSalaryChecks,
  workerStories,
} from "@/db/schema";

/**
 * Every record that points at a CV (cv_submissions.id), for the merge: rows of the merged CV move to the kept CV and
 * undo moves exactly those rows back. Re-check with `grep cvSubmissionId src/db/schema` when a table is added.
 *
 * Not moved, on purpose: the stage history (cv_submission_stage_events: the kept CV keeps its own), invoice lines
 * (frozen financial records) and cv_merges / cv_duplicate_dismissals themselves. A row whose move would break a
 * unique rule (one contract check per CV, one open help request, one check-in per day...) stays with the merged CV
 * and is listed as "kept with the merged CV".
 *
 * `key` is "<table>.<column>" in database names: the key of cv_merges.moved_rows.
 */
export type CvLink = {
  key: string;
  label: string;
  table: PgTable;
  id: AnyPgColumn;
  cv: AnyPgColumn;
  /** Extra condition (polymorphic links: staff tasks about a CV). */
  where?: SQL;
};

export const CV_LINKS: readonly CvLink[] = [
  { key: "callback_requests.cv_submission_id", label: "Call-back requests", table: callbackRequests, id: callbackRequests.id, cv: callbackRequests.cvSubmissionId },
  { key: "campus_drive_signups.cv_submission_id", label: "Campus drive sign-ups", table: campusDriveSignups, id: campusDriveSignups.id, cv: campusDriveSignups.cvSubmissionId },
  { key: "cv_submission_documents.submission_id", label: "Documents", table: cvSubmissionDocuments, id: cvSubmissionDocuments.id, cv: cvSubmissionDocuments.submissionId },
  { key: "cv_travel_steps.cv_submission_id", label: "Travel steps", table: cvTravelSteps, id: cvTravelSteps.id, cv: cvTravelSteps.cvSubmissionId },
  { key: "document_requests.cv_submission_id", label: "Document requests", table: documentRequests, id: documentRequests.id, cv: documentRequests.cvSubmissionId },
  { key: "employer_feedback.cv_submission_id", label: "Employer feedback", table: employerFeedback, id: employerFeedback.id, cv: employerFeedback.cvSubmissionId },
  { key: "employer_shortlist_items.cv_submission_id", label: "Employer shortlists", table: employerShortlistItems, id: employerShortlistItems.id, cv: employerShortlistItems.cvSubmissionId },
  { key: "employer_watch_flags.cv_submission_id", label: "Employer watch flags", table: employerWatchFlags, id: employerWatchFlags.id, cv: employerWatchFlags.cvSubmissionId },
  { key: "employer_watch_allowances.cv_submission_id", label: "Employer watch allowances", table: employerWatchAllowances, id: employerWatchAllowances.id, cv: employerWatchAllowances.cvSubmissionId },
  { key: "help_requests.cv_submission_id", label: "Help requests", table: helpRequests, id: helpRequests.id, cv: helpRequests.cvSubmissionId },
  { key: "qr_campaign_results.cv_submission_id", label: "QR campaign results", table: qrCampaignResults, id: qrCampaignResults.id, cv: qrCampaignResults.cvSubmissionId },
  { key: "referral_attributions.cv_submission_id", label: "Referral attribution", table: referralAttributions, id: referralAttributions.id, cv: referralAttributions.cvSubmissionId },
  { key: "referral_payouts.cv_submission_id", label: "Referral payouts", table: referralPayouts, id: referralPayouts.id, cv: referralPayouts.cvSubmissionId },
  { key: "resume_requests.cv_submission_id", label: "Resume requests", table: resumeRequests, id: resumeRequests.id, cv: resumeRequests.cvSubmissionId },
  { key: "worker_salary_checks.cv_submission_id", label: "Salary checks", table: workerSalaryChecks, id: workerSalaryChecks.id, cv: workerSalaryChecks.cvSubmissionId },
  { key: "skill_videos.cv_submission_id", label: "Skill videos", table: skillVideos, id: skillVideos.id, cv: skillVideos.cvSubmissionId },
  { key: "tasks.related_id", label: "Staff tasks", table: tasks, id: tasks.id, cv: tasks.relatedId, where: eq(tasks.relatedType, "cv_submission") },
  { key: "whatsapp_batch_recipients.cv_submission_id", label: "WhatsApp batches", table: whatsappBatchRecipients, id: whatsappBatchRecipients.id, cv: whatsappBatchRecipients.cvSubmissionId },
  { key: "worker_checkins.cv_submission_id", label: "Safety check-ins", table: workerCheckins, id: workerCheckins.id, cv: workerCheckins.cvSubmissionId },
  { key: "worker_contract_checks.cv_submission_id", label: "Contract check", table: workerContractChecks, id: workerContractChecks.id, cv: workerContractChecks.cvSubmissionId },
  { key: "worker_family_contacts.cv_submission_id", label: "Family contacts", table: workerFamilyContacts, id: workerFamilyContacts.id, cv: workerFamilyContacts.cvSubmissionId },
  { key: "worker_returns.cv_submission_id", label: "Returning worker record", table: workerReturns, id: workerReturns.id, cv: workerReturns.cvSubmissionId },
  { key: "worker_returns.new_cv_submission_id", label: "Returning worker record (new CV)", table: workerReturns, id: workerReturns.id, cv: workerReturns.newCvSubmissionId },
  { key: "worker_reviews.cv_submission_id", label: "Worker reviews", table: workerReviews, id: workerReviews.id, cv: workerReviews.cvSubmissionId },
  { key: "worker_review_requests.cv_submission_id", label: "Review requests", table: workerReviewRequests, id: workerReviewRequests.id, cv: workerReviewRequests.cvSubmissionId },
  { key: "worker_stories.cv_submission_id", label: "Worker stories", table: workerStories, id: workerStories.id, cv: workerStories.cvSubmissionId },
];

const BY_KEY = new Map(CV_LINKS.map((l) => [l.key, l]));

export function cvLink(key: string): CvLink | undefined {
  return BY_KEY.get(key);
}

export function cvLinkLabel(key: string): string {
  return BY_KEY.get(key)?.label ?? key;
}
