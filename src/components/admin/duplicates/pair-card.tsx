import { GitCompareArrows } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { DuplicateCvSummary, DuplicatePair } from "@/modules/duplicates/queries";
import { compareHref } from "@/modules/duplicates/rules";
import { CV_SUBMISSION_STATUS_LABELS, CV_SUBMISSION_STATUS_TONE } from "@/modules/operations/cv-submission-schemas";

import { MatchBadges } from "./match-badges";

function CvSide({ cv }: { cv: DuplicateCvSummary }) {
  return (
    <div className="min-w-0 space-y-1 rounded-lg border border-border p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/cv-submissions/${cv.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
          {cv.name}
        </Link>
        <StatusBadge tone={CV_SUBMISSION_STATUS_TONE[cv.status]} size="sm">
          {CV_SUBMISSION_STATUS_LABELS[cv.status]}
        </StatusBadge>
      </p>
      <p className="text-xs text-muted-foreground">
        {cv.code} · {cv.tradeLabel} · received <DateText value={cv.createdAt} />
      </p>
      <p className="text-xs text-muted-foreground">
        {cv.phoneMasked}
        {cv.emailMasked ? ` · ${cv.emailMasked}` : ""}
        {cv.hasCv ? "" : " · no CV file"}
      </p>
    </div>
  );
}

/** One possible duplicate in the finder: both CVs (masked contact details), what they share, and Compare. */
export function PairCard({ pair }: { pair: DuplicatePair }) {
  return (
    <li className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="duplicate-pair">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MatchBadges matched={pair.matched} />
        <Link
          href={compareHref(pair.a.id, pair.b.id)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-surface-subtle md:min-h-8"
          aria-label={`Compare ${pair.a.code} and ${pair.b.code}`}
        >
          <GitCompareArrows aria-hidden="true" className="size-4" />
          Compare
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <CvSide cv={pair.a} />
        <CvSide cv={pair.b} />
      </div>
    </li>
  );
}
