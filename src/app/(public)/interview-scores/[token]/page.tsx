import { Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SheetLinkProblem } from "@/components/interview-scores/link-problem";
import { SheetDayFacts, SheetPeopleList, SheetPrivacyNote } from "@/components/interview-scores/sheet-people-list";
import { OnlineInterviewSheetNote } from "@/components/public/online-interviews/sheet-note";
import { Callout } from "@/components/shared/callout";
import { formatSlotDate } from "@/modules/bookings/rules";
import { SCALE_HINT, SCORES_FEATURES } from "@/modules/interview-scores/constants";
import { loadLinkPage } from "@/modules/interview-scores/public";
import { canScoreToday, summariseSheet, summaryText } from "@/modules/interview-scores/rules";
import { sheetPath } from "@/modules/interview-scores/tokens";
import { employerPeople } from "@/modules/interview-scores/view";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Generic on purpose: link previews and browser history carry no names or employer data. */
export const metadata: Metadata = { title: "Interview score sheet", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * /interview-scores/<signed token>: the private page Venkat Sai sends the employer's interviewer for one interview day
 * (no login). The day's people as "Candidate N" with name, trade and token number; each opens their score sheet.
 * Link previews get a page without data; forged links 404; expired, stopped or cancelled links say so. Not tracked by
 * analytics (privacy-rules EXCLUDED_PATH_PREFIXES).
 */
export default async function InterviewScoresListPage({ params }: { params: Promise<{ token: string }> }) {
  await requireFeature(...SCORES_FEATURES);
  const { token } = await params;
  const page = await loadLinkPage(token);
  if (page.kind === "notice") return <SheetLinkProblem notice={page.notice} />;
  const { view } = page;
  const people = employerPeople(view);
  const base = sheetPath(token);

  return (
    <div className="container-page max-w-3xl space-y-6 py-10 sm:py-14">
      <header className="space-y-3">
        <p className="label-dot">Venkat Sai Global · interview score sheet</p>
        <h1 className="font-display text-3xl text-foreground">{view.slot.title}</h1>
        <SheetDayFacts slot={view.slot} />
        <OnlineInterviewSheetNote slotId={view.slot.id} />
      </header>
      {canScoreToday(view.slot.date) ? (
        <p className="text-muted-foreground">
          {SCALE_HINT} Open each person, give the scores and choose Selected, Hold or Not selected. You can change them while this link works.
        </p>
      ) : (
        <Callout tone="info" title={`Scoring opens on ${formatSlotDate(view.slot.date)}`}>
          You can see who is booked now. Come back on the interview day to score them.
        </Callout>
      )}
      <p className="text-sm font-medium text-foreground" data-testid="score-sheet-summary">
        {summaryText(summariseSheet(people))}
      </p>
      <SheetPeopleList people={people} criteria={view.criteria} personBase={base} />
      <div className="flex flex-wrap gap-4 text-sm">
        <Link href={`${base}/print?blank=1`} className="inline-flex min-h-11 items-center gap-1.5 font-medium text-teal-strong underline underline-offset-4">
          <Printer className="size-4" aria-hidden="true" />
          Print blank sheets
        </Link>
        <Link href={`${base}/print`} className="inline-flex min-h-11 items-center gap-1.5 font-medium text-teal-strong underline underline-offset-4">
          <Printer className="size-4" aria-hidden="true" />
          Print your scores
        </Link>
      </div>
      <SheetPrivacyNote />
    </div>
  );
}
