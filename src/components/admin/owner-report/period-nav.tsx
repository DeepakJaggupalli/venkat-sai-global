import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { LinkTabs } from "@/components/shared/link-tabs";
import { Button } from "@/components/ui/button";
import { reportHref } from "@/modules/owner-report/periods";
import { OWNER_REPORT_PATH } from "@/modules/owner-report/schemas";
import type { ReportRange } from "@/modules/owner-report/types";

/** Week | Month tabs, the period heading, and links to the period before, the next one and the latest. Server component. */
export function PeriodNav({ range }: { range: ReportRange }) {
  const unit = range.kind === "week" ? "week" : "month";
  return (
    <div className="space-y-4 print:hidden">
      <LinkTabs
        label="Report period"
        activeHref={reportHref(OWNER_REPORT_PATH, range.kind)}
        items={[
          { href: reportHref(OWNER_REPORT_PATH, "week"), label: "Week" },
          { href: reportHref(OWNER_REPORT_PATH, "month"), label: "Month" },
        ]}
      />
      <nav aria-label={`Choose the ${unit}`} className="flex flex-wrap items-center gap-2">
        {range.prevStart ? (
          <Button asChild variant="outline" size="sm" className="min-h-11 md:min-h-8">
            <Link href={reportHref(OWNER_REPORT_PATH, range.kind, range.prevStart)} data-testid="report-prev">
              <ChevronLeft aria-hidden="true" />
              Previous {unit}
            </Link>
          </Button>
        ) : null}
        {range.nextStart ? (
          <Button asChild variant="outline" size="sm" className="min-h-11 md:min-h-8">
            <Link href={reportHref(OWNER_REPORT_PATH, range.kind, range.nextStart)} data-testid="report-next">
              Next {unit}
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        ) : null}
        {range.isDefault ? null : (
          <Button asChild variant="ghost" size="sm" className="min-h-11 md:min-h-8">
            <Link href={reportHref(OWNER_REPORT_PATH, range.kind)}>Last full {unit}</Link>
          </Button>
        )}
      </nav>
    </div>
  );
}

/** "30 Nov to 6 Dec 2026 (so far)" as the report's period heading (printed too). */
export function PeriodHeading({ range }: { range: ReportRange }) {
  return (
    <h2 className="font-heading text-xl font-bold text-foreground" data-testid="report-period">
      {range.label}
      {range.partial ? <span className="font-normal text-muted-foreground"> (so far)</span> : null}
    </h2>
  );
}
