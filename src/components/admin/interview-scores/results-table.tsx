import Link from "next/link";
import { Users } from "lucide-react";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import type { InterviewScoreCriterion } from "@/db/schema/interview-scores";
import { BOOKING_OUTCOME_LABELS, BOOKING_OUTCOME_TONE } from "@/modules/bookings/schemas";
import { newRequestHref } from "@/modules/document-requests/rules";
import { DECISION_LABELS, DECISION_TONE, SOURCE_LABELS } from "@/modules/interview-scores/constants";
import type { PersonLinks } from "@/modules/interview-scores/queries";
import { applyState, averageScore, averageText, candidateLabel } from "@/modules/interview-scores/rules";
import type { SheetPerson } from "@/modules/interview-scores/view";

import { ApplyDecisionButton } from "./apply-decision-button";
import { StaffScoreDialog } from "./staff-score-dialog";

type Props = {
  sheetId: string;
  criteria: readonly InterviewScoreCriterion[];
  people: readonly SheetPerson[];
  links: ReadonlyMap<string, PersonLinks>;
  /** candidates.manage (moving a linked CV to Selected). */
  canMoveCv: boolean;
  /** Document requests are on and the viewer may ask (candidates.view and candidates.manage). */
  canAskDocuments: boolean;
  /** Typing in paper sheets is open (not a cancelled day, and the interview date has come). */
  canType: boolean;
};

const HIDDEN_TEXT = { cancelled: "Booking cancelled: not on the employer's sheet", minor: "Under 18: not on the employer's sheet" } as const;

/**
 * The day's results for staff: each person's scores and average, the employer's decision, note and interviewer, the
 * booking's current result, and Apply (or "Changed since applied"). Rows link to the profile or CV behind the booking
 * (staff with candidates.view); a Selected row also links to "Ask for documents" for that person (document requests).
 * People hidden from the employer are listed with the reason.
 */
export function ResultsTable({ sheetId, criteria, people, links, canMoveCv, canAskDocuments, canType }: Props) {
  return (
    <DataTable
      caption="Interview scores, one row per person"
      rows={[...people]}
      getRowId={(p) => p.id}
      columns={[
        { id: "number", header: "No.", nowrap: true, hideOnMobile: true, cell: (p) => <span className="tabular-nums">{p.number}</span> },
        {
          id: "name",
          header: "Person",
          primary: true,
          cell: (p) => {
            const href = links.get(p.bookingId)?.profileHref ?? null;
            return (
              <div className="min-w-0" data-testid="score-row">
                <p className="font-medium text-foreground">
                  {candidateLabel(p.number)}:{" "}
                  {href ? (
                    <Link href={href} className="text-teal-strong underline underline-offset-4">
                      {p.name}
                    </Link>
                  ) : (
                    p.name
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {p.trade}
                  {p.tokenNumber !== null ? ` · Token ${p.tokenNumber}` : ""} · {p.bookingCode}
                </p>
                {p.hidden ? <p className="mt-1 text-xs font-medium text-warning-strong">{HIDDEN_TEXT[p.hidden]}</p> : null}
              </div>
            );
          },
        },
        {
          id: "scores",
          header: "Scores",
          cell: (p) =>
            Object.keys(p.scores).length ? (
              <dl className="grid grid-cols-[auto_auto] gap-x-3 text-xs">
                {criteria.map((c) => (
                  <div key={c.key} className="contents">
                    <dt className="text-muted-foreground">{c.label}</dt>
                    <dd className="tabular-nums text-foreground">{p.scores[c.key] ?? "-"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <span className="text-muted-foreground">Not scored</span>
            ),
        },
        { id: "average", header: "Average", align: "right", cell: (p) => <span className="font-semibold tabular-nums">{averageText(averageScore(criteria, p.scores))}</span> },
        {
          id: "decision",
          header: "Employer decision",
          cell: (p) => (
            <div className="min-w-0 space-y-1">
              {p.decision ? (
                <StatusBadge size="sm" tone={DECISION_TONE[p.decision]}>
                  {DECISION_LABELS[p.decision]}
                </StatusBadge>
              ) : (
                <span className="text-sm text-muted-foreground">Not decided</span>
              )}
              {p.note ? <p className="max-w-xs text-xs whitespace-pre-line text-foreground">{p.note}</p> : null}
              {p.scoredAt ? (
                <p className="text-xs text-muted-foreground">
                  {p.interviewerName ?? "Interviewer not named"}
                  {p.source ? ` · ${SOURCE_LABELS[p.source]}` : ""} · <RelativeTime value={p.scoredAt} />
                </p>
              ) : null}
            </div>
          ),
        },
        {
          id: "result",
          header: "Booking result",
          cell: (p) => {
            const state = applyState(p, p.bookingOutcome);
            const person = links.get(p.bookingId)?.person ?? null;
            const selected = p.decision === "selected" || p.bookingOutcome === "selected";
            const askHref = canAskDocuments && person && selected && p.hidden === null && p.bookingStatus !== "cancelled" ? newRequestHref(person) : null;
            return (
              <div className="flex flex-col items-start gap-1.5">
                {p.bookingOutcome ? (
                  <StatusBadge size="sm" tone={BOOKING_OUTCOME_TONE[p.bookingOutcome]}>
                    {BOOKING_OUTCOME_LABELS[p.bookingOutcome]}
                  </StatusBadge>
                ) : (
                  <span className="text-sm text-muted-foreground">No result yet</span>
                )}
                {state === "changed" ? <p className="text-xs font-medium text-warning-strong">Changed since applied</p> : null}
                {(state === "apply" || state === "changed") && p.decision && p.bookingStatus !== "cancelled" ? (
                  <ApplyDecisionButton key={p.decision} scoreId={p.id} decision={p.decision} changed={state === "changed"} cv={links.get(p.bookingId)?.cv ?? null} canMoveCv={canMoveCv} label={candidateLabel(p.number)} />
                ) : null}
                {state === "done" && p.appliedAt ? <p className="text-xs text-muted-foreground">Applied</p> : null}
                {askHref ? (
                  <Link href={askHref} className="text-xs font-medium text-teal-strong underline underline-offset-4" data-testid="scores-ask-documents">
                    Ask for documents<span className="sr-only">: {candidateLabel(p.number)}</span>
                  </Link>
                ) : null}
              </div>
            );
          },
        },
        {
          id: "type",
          header: "Paper sheet",
          cell: (p) =>
            canType && p.hidden === null ? (
              <StaffScoreDialog
                sheetId={sheetId}
                criteria={criteria}
                person={{
                  number: p.number,
                  name: p.name,
                  trade: p.trade,
                  tokenNumber: p.tokenNumber,
                  scores: p.scores,
                  decision: p.decision,
                  note: p.note,
                  interviewerName: p.interviewerName,
                  scoredAt: p.scoredAt?.toISOString() ?? null,
                }}
              />
            ) : (
              <span className="text-muted-foreground">-</span>
            ),
        },
      ]}
      empty={<EmptyState icon={<Users />} title="Nobody is on the score sheet yet" description="Individual bookings of this day get a row when the sheet is set up or opened. Group bookings never do: add each worker as an individual booking at the desk." />}
    />
  );
}
