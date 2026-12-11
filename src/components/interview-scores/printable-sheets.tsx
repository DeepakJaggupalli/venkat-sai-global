import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { PrintButton } from "@/components/public/seo-landing/print-button";
import type { SlotBookingOutcome } from "@/db/schema/bookings";
import type { InterviewScoreCriterion } from "@/db/schema/interview-scores";
import { formatExportDateTime } from "@/lib/xlsx-export";
import { formatSlotDate, formatTimeRange } from "@/modules/bookings/rules";
import { DECISION_LABELS, DECISION_VALUES, EMPLOYER_PRIVACY_LINE, SCORE_LABELS, SCORE_VALUES } from "@/modules/interview-scores/constants";
import { averageScore, averageText, candidateLabel } from "@/modules/interview-scores/rules";
import type { SheetSlot } from "@/modules/interview-scores/view";

export type PrintPerson = {
  number: number;
  name: string;
  trade: string;
  tokenNumber: number | null;
  scores: Record<string, number>;
  decision: SlotBookingOutcome | null;
  note: string | null;
  interviewerName: string | null;
};

type Props = {
  slot: Pick<SheetSlot, "code" | "title" | "trade" | "date" | "startTime" | "endTime" | "venue" | "employerName">;
  criteria: readonly InterviewScoreCriterion[];
  people: readonly PrintPerson[];
  /** Blank boxes to fill in by hand (names printed), or the saved scores. */
  blank: boolean;
  back: { href: string; label: string };
};

/** Spare blank sheets after the named ones, for people added at the desk on the day. */
const SPARE_SHEETS = 2;

/** Only the sheets are printed, one person per A4 page (the site shell and these controls are hidden on paper). */
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  #score-sheets, #score-sheets * { visibility: visible !important; }
  #score-sheets { position: absolute; left: 0; top: 0; width: 100%; }
  #score-sheets > article { border: 0 !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; break-after: page; }
  #score-sheets > article:last-child { break-after: auto; }
}`;

const CELL = "border border-[#9ca3af] px-2 py-1.5 align-middle";

/** A tick box for pen and paper, with its label. The drawn X is hidden from screen readers, so a filled box says "chosen". */
function Box({ checked, children }: { checked: boolean; children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-grid size-5 place-items-center border border-black text-xs font-bold" aria-hidden="true">
        {checked ? "X" : ""}
      </span>
      {children}
      {checked ? <span className="sr-only"> (chosen)</span> : null}
    </span>
  );
}

/**
 * Printable employer interview score sheets: one person per page with the day's facts, a 1 to 5 row per criterion,
 * the decision, note lines and the interviewer's name and signature. Blank sheets (to fill in by hand, typed in later
 * by staff) or filled ones. Never phone numbers, staff notes or agency names.
 */
export function PrintableSheets({ slot, criteria, people, blank, back }: Props) {
  const sheets: (PrintPerson | null)[] = blank ? [...people, ...Array.from({ length: SPARE_SHEETS }, () => null)] : [...people];
  return (
    <div className="space-y-4">
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={back.href} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {back.label}
        </Link>
        <PrintButton label="Print" />
      </div>
      <p className="text-sm text-muted-foreground print:hidden">
        {blank ? "Blank sheets, one person per page, plus spare sheets for people added on the day." : "The saved scores, one person per page."} Only the sheets below are printed.
      </p>
      {sheets.length ? null : <p className="text-sm text-muted-foreground">Nobody is on this score sheet yet.</p>}
      <div id="score-sheets" className="space-y-6">
        {sheets.map((p, i) => (
          <article key={p ? p.number : `spare-${i}`} className="rounded-xl border border-border bg-white p-4 text-[13px] text-black sm:p-8" aria-label={p ? candidateLabel(p.number) : "Spare sheet"} data-testid="print-score-sheet">
            <header className="border-b-2 border-black pb-3">
              <p className="text-lg font-bold">Venkat Sai Global - employer interview score sheet</p>
              <p className="text-xs">
                {slot.code} · {formatSlotDate(slot.date)}, {formatTimeRange(slot.startTime, slot.endTime)} · {slot.venue}
              </p>
            </header>
            <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
              <div className="flex gap-2">
                <dt className="font-semibold">Candidate:</dt>
                <dd>{p ? `${p.number}` : "______"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-semibold">Token:</dt>
                <dd>{p?.tokenNumber ?? "______"}</dd>
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <dt className="font-semibold">Name:</dt>
                <dd>{p ? p.name : "________________________________________"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-semibold">Trade:</dt>
                <dd>{p ? p.trade : slot.trade}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-semibold">Interview:</dt>
                <dd>
                  {slot.title}
                  {slot.employerName ? ` (${slot.employerName})` : ""}
                </dd>
              </div>
            </dl>

            <table className="mt-4 w-full border-collapse">
              <caption className="sr-only">Scores from 1 (poor) to 5 (excellent)</caption>
              <thead>
                <tr className="bg-[#f3f4f6]">
                  <th scope="col" className={`${CELL} text-left`}>
                    Criterion
                  </th>
                  {SCORE_VALUES.map((n) => (
                    <th key={n} scope="col" className={`${CELL} w-16 text-center`}>
                      {n}
                      <span className="block text-[10px] font-normal">{SCORE_LABELS[n]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {criteria.map((c) => (
                  <tr key={c.key} className="h-10">
                    <th scope="row" className={`${CELL} text-left font-medium`}>
                      {c.label}
                    </th>
                    {SCORE_VALUES.map((n) => (
                      <td key={n} className={`${CELL} text-center`}>
                        <Box checked={!blank && p?.scores[c.key] === n} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!blank && p ? <p className="mt-2 font-semibold">Average: {averageText(averageScore(criteria, p.scores))}</p> : null}

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
              <span className="font-semibold">Decision:</span>
              {DECISION_VALUES.map((d) => (
                <Box key={d} checked={!blank && p?.decision === d}>
                  {DECISION_LABELS[d]}
                </Box>
              ))}
            </div>

            <div className="mt-4">
              <p className="font-semibold">Note:</p>
              {!blank && p?.note ? (
                <p className="mt-1 whitespace-pre-line">{p.note}</p>
              ) : (
                <div className="mt-1 space-y-5" aria-hidden="true">
                  <div className="border-b border-[#9ca3af]" />
                  <div className="border-b border-[#9ca3af]" />
                  <div className="border-b border-[#9ca3af]" />
                </div>
              )}
            </div>

            <div className="mt-8 grid gap-6 sm:grid-cols-2">
              <p>Interviewer: {!blank && p?.interviewerName ? p.interviewerName : "______________________"}</p>
              <p>Signature: ______________________</p>
            </div>
            <p className="mt-6 text-[11px] text-[#4b5563]">
              {EMPLOYER_PRIVACY_LINE} Printed {formatExportDateTime(new Date())} (India time). Personal data: keep this sheet safe and destroy it when no longer needed.
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
