import type { Metadata } from "next";

import { SheetLinkProblem } from "@/components/interview-scores/link-problem";
import { PrintableSheets } from "@/components/interview-scores/printable-sheets";
import { sp as pick, type SearchParams } from "@/lib/http";
import { SCORES_FEATURES } from "@/modules/interview-scores/constants";
import { loadLinkPage } from "@/modules/interview-scores/public";
import { sheetPath } from "@/modules/interview-scores/tokens";
import { employerPeople } from "@/modules/interview-scores/view";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Interview score sheet", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Printable sheets for the interviewer: blank (?blank=1) to fill in by hand, or their saved scores. */
export default async function InterviewScoresPrintPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature(...SCORES_FEATURES);
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const page = await loadLinkPage(token);
  if (page.kind === "notice") return <SheetLinkProblem notice={page.notice} />;
  const { view } = page;
  return (
    <div className="container-page max-w-4xl py-8">
      <PrintableSheets slot={view.slot} criteria={view.criteria} people={employerPeople(view)} blank={pick(sp, "blank") === "1"} back={{ href: sheetPath(token), label: "Back to the list" }} />
    </div>
  );
}
