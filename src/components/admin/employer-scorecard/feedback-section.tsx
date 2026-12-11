import { MessageSquareQuote, Star } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";
import { ratingText, WORKER_REVIEW_STATUS_LABELS, WORKER_REVIEW_STATUS_TONE } from "@/modules/worker-reviews/schemas";

const outOfFive = (value: number | null) => (value === null ? null : `${value} out of 5`);
const LINK = "font-medium underline underline-offset-4";

/** How the employer rated the workers we placed there (information only; it never changes the signal). */
export function FeedbackSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { feedback, can } = scorecard;
  if (!feedback) return null;
  return (
    <SectionCard
      id="scorecard-feedback"
      title="Employer feedback on our workers"
      icon={<Star />}
      description="How this employer rated the workers we placed there. It shows how our workers do, so it never changes the signal."
    >
      <KeyValueList
        columns={2}
        dense
        emptyText="No answers yet"
        items={[
          { label: "Answers", value: feedback.answered },
          { label: "Waiting for an answer", value: feedback.waiting },
          { label: "Average work quality", value: outOfFive(feedback.avgWorkQuality) },
          { label: "Average conduct", value: outOfFive(feedback.avgConduct) },
          { label: "Would hire the worker again", value: feedback.answered ? `Yes ${feedback.wouldRehireYes} · No ${feedback.wouldRehireNo}` : null },
        ]}
      />
      {can.manageWorkers ? (
        <p className="mt-3 text-sm">
          <Link href="/admin/employer-feedback" className={LINK}>
            Open employer feedback
          </Link>
        </p>
      ) : null}
    </SectionCard>
  );
}

/**
 * Reviews from workers placed with the employer. The review asks about OUR service, not the employer, so it is shown
 * for context only. The texts (latest three) need candidates.manage, like the reviews page.
 */
export function ReviewsSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { reviews, timeZone } = scorecard;
  if (!reviews) return null;
  return (
    <SectionCard
      id="scorecard-reviews"
      title="Reviews from workers placed here"
      icon={<MessageSquareQuote />}
      description="Workers rate their experience with Venkat Sai, not the employer. Shown for context; they never change the signal. Rejected reviews are left out."
    >
      <div className="space-y-4">
        <KeyValueList
          columns={3}
          dense
          emptyText="No reviews yet"
          items={[
            { label: "Reviews", value: reviews.count },
            { label: "Average stars", value: outOfFive(reviews.avgRating) },
            { label: "2 stars or fewer", value: reviews.count ? reviews.lowRatings : null },
          ]}
        />
        {reviews.recent?.length ? (
          <ul className="space-y-3" aria-label="Latest reviews">
            {reviews.recent.map((r) => (
              <li key={r.id} className="space-y-1 rounded-lg border border-border p-3">
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{ratingText(r.rating)}</span>
                  <span>
                    {r.displayName} · <DateText value={r.createdAt} timeZone={timeZone} />
                  </span>
                  <StatusBadge size="sm" tone={WORKER_REVIEW_STATUS_TONE[r.status]}>
                    {WORKER_REVIEW_STATUS_LABELS[r.status]}
                  </StatusBadge>
                </p>
                <p className="text-sm whitespace-pre-line text-foreground">{r.body}</p>
              </li>
            ))}
          </ul>
        ) : null}
        {reviews.recent ? (
          <p className="text-sm">
            <Link href="/admin/reviews" className={LINK}>
              Open worker reviews
            </Link>
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}
