import Link from "next/link";
import type { ReactNode } from "react";

import { labelOf, SUBMISSION_STATUS } from "@/components/recruiter/labels";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { TrackerStageFacts } from "@/modules/partner-portal/tracker";
import type { PartnerSubmissionListItem } from "@/modules/recruitment/partner-queries";

import { StageStrip } from "./stage-strip";

export type SubmissionCardItem = Pick<PartnerSubmissionListItem, "id" | "code" | "status" | "createdAt" | "jobTitle" | "partnerFeedback"> & {
  candidateName: string;
  /** The stage strip (null when it could not be read: the review status still shows). */
  stage: TrackerStageFacts | null;
};

/** Submission list items as SubmissionCardItem (stages keyed by submission id from stagesForSubmissions). */
export function toSubmissionCards(items: readonly PartnerSubmissionListItem[], stages: ReadonlyMap<string, TrackerStageFacts> | null): SubmissionCardItem[] {
  return items.map((s) => ({
    id: s.id,
    code: s.code,
    status: s.status,
    createdAt: s.createdAt,
    jobTitle: s.jobTitle,
    partnerFeedback: s.partnerFeedback,
    candidateName: s.candidate.displayName,
    stage: stages?.get(s.id) ?? null,
  }));
}

/**
 * Partner Portal new look: one row per submitted candidate with the name (opens the submission), the reference, job
 * and date, Venkat Sai's review status, the stage strip and the partner feedback. An empty list shows `empty`.
 */
export function SubmissionCards({ items, timeZone, label, empty, showJob = true }: { items: readonly SubmissionCardItem[]; timeZone?: string; label: string; empty: ReactNode; showJob?: boolean }) {
  if (!items.length) return <>{empty}</>;
  return (
    <ul aria-label={label} className="divide-y divide-border">
      {items.map((s) => {
        const review = labelOf(SUBMISSION_STATUS, s.status);
        return (
          <li key={s.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:gap-6">
            <div className="min-w-0 space-y-1">
              <Link
                href={`/recruiter/submissions/${s.id}`}
                className="inline-flex min-h-11 items-center font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0"
              >
                {s.candidateName}
              </Link>
              <p className="text-xs text-muted-foreground">
                {s.code}
                {showJob ? ` · ${s.jobTitle ?? "Job to be decided by Venkat Sai"}` : null} · submitted <DateText value={s.createdAt} timeZone={timeZone} />
              </p>
              <StatusBadge tone={review.tone} size="sm" srPrefix="Our review:">
                {review.label}
              </StatusBadge>
            </div>
            <div className="min-w-0 space-y-2">
              {s.stage ? <StageStrip stage={s.stage.stage} interviewed={s.stage.interviewed} stageAt={s.stage.stageAt} timeZone={timeZone} candidateName={s.candidateName} /> : null}
              {s.partnerFeedback ? (
                <p className="line-clamp-2 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Feedback: </span>
                  {s.partnerFeedback}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
