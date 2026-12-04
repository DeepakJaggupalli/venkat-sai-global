/**
 * Employer watch list rules (pure, client-safe). Which staff steps "move a worker forward" toward an employer (the
 * steps a Do not send flag blocks), the effective level, allowances, who may add which level, and the blocked message.
 * Stopping, holding, cancelling and recording facts never count as moving forward.
 */
import type { EmployerWatchLevel, EmployerWatchReason } from "@/db/schema/employer-watch";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { RequirementStatus } from "@/db/schema/operations";
import type { MobilisationStatus, WorkflowStageCategory } from "@/db/schema/recruitment";
import { REQUIREMENT_DELIVERY_STATUSES } from "@/modules/operations/constants";
import { CV_SUBMISSION_JOURNEY } from "@/modules/operations/cv-submission-schemas";
import { mobilisationRank } from "@/modules/recruitment/mobilisation-rules";
import { CATEGORY_RANK } from "@/modules/recruitment/workflow";

import { WATCH_LEVEL_RANK, WATCH_REASON_LABELS, WATCH_SUBJECT_NOUNS, type WatchSubjectKind, type WatchTab } from "./constants";

/** What a blocked step is about: one requirement, one worker in the hiring pipeline, or one CV. */
export type WatchSubject = { requirementId: string } | { candidateId: string } | { cvSubmissionId: string };
export type WatchSubjectRef = { kind: WatchSubjectKind; id: string };

export function subjectRef(subject: WatchSubject): WatchSubjectRef {
  if ("requirementId" in subject) return { kind: "requirement", id: subject.requirementId };
  if ("candidateId" in subject) return { kind: "candidate", id: subject.candidateId };
  return { kind: "cv_submission", id: subject.cvSubmissionId };
}

/** The highest level among active flags (Do not send beats Watch); null when there are none. */
export function effectiveLevel(levels: readonly EmployerWatchLevel[]): EmployerWatchLevel | null {
  let best: EmployerWatchLevel | null = null;
  for (const level of levels) if (!best || WATCH_LEVEL_RANK[level] > WATCH_LEVEL_RANK[best]) best = level;
  return best;
}

const PIPELINE_SENDING: readonly WorkflowStageCategory[] = ["interview", "decision", "offer", "pre_joining"];
const pipelineRank = (category: WorkflowStageCategory) => (category === "closed" || category === "rejected" || category === "withdrawn" ? -1 : CATEGORY_RANK[category]);

/** A pipeline move into interview, decision, offer or pre-joining that steps forward (reopening a closed application counts). */
export function pipelineMoveSendsWorker(from: WorkflowStageCategory, to: WorkflowStageCategory): boolean {
  return PIPELINE_SENDING.includes(to) && pipelineRank(to) > pipelineRank(from);
}

const CV_SENDING: readonly CvSubmissionStatus[] = ["selected", "medical", "visa", "ticket", "departed"];
const cvRank = (status: CvSubmissionStatus) => (CV_SUBMISSION_JOURNEY as readonly CvSubmissionStatus[]).indexOf(status);

/** A Send-your-CV stage move forward into Selected, Medical, Visa, Ticket or Departed (On hold / Not suitable rank lowest). */
export function cvMoveSendsWorker(from: CvSubmissionStatus, to: CvSubmissionStatus): boolean {
  return CV_SENDING.includes(to) && cvRank(to) > cvRank(from);
}

const MOBILISATION_SENDING: readonly MobilisationStatus[] = ["medical", "visa_processing", "emigration_clearance", "travel_booked", "departed"];

/** A mobilisation step forward into medical, visa, emigration clearance, travel booked or departed (On hold / Cancelled rank lowest). */
export function mobilisationMoveSendsWorker(from: MobilisationStatus, to: MobilisationStatus): boolean {
  return MOBILISATION_SENDING.includes(to) && mobilisationRank(to) > mobilisationRank(from);
}

const REQUIREMENT_STARTS: readonly RequirementStatus[] = ["approved", "sourcing", "in_progress", "partially_filled"];

/** A requirement status move that starts (or resumes) delivery from a status outside the delivery stages. */
export function requirementMoveStartsDelivery(from: RequirementStatus, to: RequirementStatus): boolean {
  return REQUIREMENT_STARTS.includes(to) && !REQUIREMENT_DELIVERY_STATUSES.includes(from);
}

/** Do-not-send flags the subject has no live allowance for (a newer flag needs a new allowance). */
export function unallowedFlags<T extends { id: string }>(doNotSendFlags: readonly T[], allowedFlagIds: ReadonlySet<string>): T[] {
  return doNotSendFlags.filter((f) => !allowedFlagIds.has(f.id));
}

/** Watch: people who hear from workers (candidates.manage) or manage employers. Do not send: employer managers only. */
export function canFlagLevel(permissions: ReadonlySet<string>, level: EmployerWatchLevel): boolean {
  if (level === "do_not_send") return permissions.has("orgs.manage");
  return permissions.has("orgs.manage") || permissions.has("candidates.manage");
}

/** The list page opens on Do not send when there is any, otherwise on Watch. */
export function defaultWatchTab(counts: Readonly<Record<WatchTab, number>>): WatchTab {
  return counts.do_not_send > 0 ? "do_not_send" : "watch";
}

/** Reason labels, each once, in the order given. */
export function reasonList(reasons: readonly EmployerWatchReason[]): string {
  return [...new Set(reasons)].map((r) => WATCH_REASON_LABELS[r]).join(", ");
}

/** The message a blocked staff step shows: names the employer and reasons, never the flag details. */
export function doNotSendMessage(input: { employerName: string; reasons: readonly EmployerWatchReason[]; subject: WatchSubjectKind }): string {
  const noun = WATCH_SUBJECT_NOUNS[input.subject];
  return `Do not send: ${input.employerName} is on the employer watch list (${reasonList(input.reasons)}). This step is blocked. Someone who can manage employers can allow ${noun} on its page, with a reason, or clear the flag.`;
}

/**
 * The message when adding a worker to one of the employer's jobs is blocked (staff assignment, accepted partner
 * submission). The worker has no page with this employer yet, so it names only the overrides that exist: the job's
 * requirement (when it is the employer's own) or the worker on an application they already have with the employer.
 */
export function addWorkerBlockedMessage(input: { employerName: string; reasons: readonly EmployerWatchReason[]; requirementCanBeAllowed: boolean }): string {
  const requirement = input.requirementCanBeAllowed ? "the job's requirement on its page, or " : "";
  return `Do not send: ${input.employerName} is on the employer watch list (${reasonList(input.reasons)}). Adding a worker to this employer's job is blocked. Someone who can manage employers can allow ${requirement}the worker on an application they already have with this employer, with a reason, or clear the flag.`;
}
