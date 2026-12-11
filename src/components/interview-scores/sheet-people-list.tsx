import { ChevronRight, Users } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import type { InterviewScoreCriterion } from "@/db/schema/interview-scores";
import { formatSlotDate, formatTimeRange } from "@/modules/bookings/rules";
import { DECISION_LABELS, DECISION_TONE, EMPLOYER_PRIVACY_LINE, NO_FEES_LINE } from "@/modules/interview-scores/constants";
import { averageScore, averageText, candidateLabel } from "@/modules/interview-scores/rules";
import type { EmployerPerson, SheetSlot } from "@/modules/interview-scores/view";

/** The day's facts the employer may see (never the booking list, phone numbers or staff notes). */
export function SheetDayFacts({ slot }: { slot: Pick<SheetSlot, "code" | "title" | "trade" | "date" | "startTime" | "endTime" | "venue" | "employerName"> }) {
  const items = [
    { term: "Date", value: `${formatSlotDate(slot.date)}, ${formatTimeRange(slot.startTime, slot.endTime)}` },
    { term: "Place", value: slot.venue },
    { term: "Trade", value: slot.trade },
    { term: "Employer", value: slot.employerName },
    { term: "Reference", value: slot.code },
  ].filter((i) => i.value);
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.term} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{i.term}</dt>
          <dd className="text-foreground">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The two lines every employer page carries: who reads the scores, and that workers never pay. */
export function SheetPrivacyNote() {
  return (
    <p className="text-sm text-muted-foreground" data-testid="score-sheet-privacy">
      {EMPLOYER_PRIVACY_LINE} {NO_FEES_LINE}
    </p>
  );
}

/**
 * The day's people for the employer: "Candidate N" with the name, trade and walk-in token number, whether they are
 * scored, the average and the decision; each links to their sheet. Only what the employer may see is passed in.
 */
export function SheetPeopleList({ people, criteria, personBase }: { people: readonly EmployerPerson[]; criteria: readonly InterviewScoreCriterion[]; personBase: string }) {
  if (!people.length) {
    return <EmptyState icon={<Users />} title="Nobody is on this sheet yet" description="People appear here when they are booked for the interview day. Reload the page after Venkat Sai adds someone at the desk." />;
  }
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-white" data-testid="score-sheet-people">
      {people.map((p) => {
        const average = averageScore(criteria, p.scores);
        return (
          <li key={p.id}>
            <Link href={`${personBase}/${p.number}`} className="flex min-h-16 items-center gap-4 px-4 py-3 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring" data-testid="score-sheet-person">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-subtle text-sm font-bold tabular-nums text-foreground" aria-hidden="true">
                {p.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-foreground">
                  {candidateLabel(p.number)}: {p.name}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {p.trade}
                  {p.tokenNumber !== null ? ` · Token ${p.tokenNumber}` : ""}
                  {average !== null ? ` · Average ${averageText(average)}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                {p.decision ? (
                  <StatusBadge size="sm" tone={DECISION_TONE[p.decision]}>
                    {DECISION_LABELS[p.decision]}
                  </StatusBadge>
                ) : (
                  <StatusBadge size="sm" tone={p.scoredAt ? "info" : "neutral"}>
                    {p.scoredAt ? "Scored" : "Not scored"}
                  </StatusBadge>
                )}
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
