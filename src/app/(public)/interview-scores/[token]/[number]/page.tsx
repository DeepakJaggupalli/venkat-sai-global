import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SheetLinkProblem } from "@/components/interview-scores/link-problem";
import { ScoreSheetForm } from "@/components/interview-scores/score-sheet-form";
import { SheetPrivacyNote } from "@/components/interview-scores/sheet-people-list";
import { Callout } from "@/components/shared/callout";
import { formatSlotDate } from "@/modules/bookings/rules";
import { MAX_NUMBER, SCORES_FEATURES } from "@/modules/interview-scores/constants";
import { loadLinkPage } from "@/modules/interview-scores/public";
import { candidateLabel, canScoreToday } from "@/modules/interview-scores/rules";
import { sheetPath } from "@/modules/interview-scores/tokens";
import { employerPeople } from "@/modules/interview-scores/view";
import { requireFeature } from "@/modules/settings/feature-gate";

import { saveLinkScoreAction } from "../actions";

export const metadata: Metadata = { title: "Interview score sheet", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** One person's score sheet on the private link (Save, Save and next). Only people the employer may see. */
export default async function InterviewScorePersonPage({ params }: { params: Promise<{ token: string; number: string }> }) {
  await requireFeature(...SCORES_FEATURES);
  const { token, number: raw } = await params;
  const number = /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(number) || number < 1 || number > MAX_NUMBER) notFound();
  const page = await loadLinkPage(token);
  if (page.kind === "notice") return <SheetLinkProblem notice={page.notice} />;
  const { view } = page;
  const person = employerPeople(view).find((p) => p.number === number);
  if (!person) notFound();
  const base = sheetPath(token);

  return (
    <div className="container-page max-w-3xl space-y-6 py-10 sm:py-14">
      <header className="space-y-2">
        <p className="label-dot">
          {view.slot.title} · {formatSlotDate(view.slot.date, "short")}
        </p>
        <h1 className="font-display text-3xl text-foreground">
          {candidateLabel(person.number)}: {person.name}
        </h1>
        <p className="text-muted-foreground">
          {person.trade}
          {person.tokenNumber !== null ? ` · Token ${person.tokenNumber}` : ""}
        </p>
      </header>
      {canScoreToday(view.slot.date) ? (
        <ScoreSheetForm
          key={person.number}
          action={saveLinkScoreAction}
          hidden={{ token }}
          criteria={view.criteria}
          person={{ ...person, scoredAt: person.scoredAt?.toISOString() ?? null }}
          nameRequired
          listHref={base}
          personBase={base}
        />
      ) : (
        <Callout tone="info" title={`Scoring opens on ${formatSlotDate(view.slot.date)}`}>
          Come back on the interview day to score this person.
        </Callout>
      )}
      <SheetPrivacyNote />
    </div>
  );
}
