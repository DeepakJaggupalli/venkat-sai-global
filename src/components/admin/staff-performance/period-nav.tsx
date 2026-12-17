import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { LinkTabs } from "@/components/shared/link-tabs";
import { Button } from "@/components/ui/button";
import type { ReportRange } from "@/modules/owner-report/types";
import { staffPerformanceHref, type StaffSortKey } from "@/modules/staff-performance/metrics";

type Props = { range: ReportRange; sort: { by: StaffSortKey; dir: "asc" | "desc" } };

/**
 * Week | Month tabs and links to the period before, the next one and the latest, keeping the table's sort. The same
 * periods as the weekly report (India time, the current period compared with the same elapsed time). Server component.
 */
export function StaffPeriodNav({ range, sort }: Props) {
  const unit = range.kind === "week" ? "week" : "month";
  const href = (start?: string | null) => staffPerformanceHref(range.kind, start, sort);
  return (
    <div className="space-y-4 print:hidden">
      <LinkTabs
        label="Period"
        activeHref={staffPerformanceHref(range.kind, null, sort)}
        items={[
          { href: staffPerformanceHref("week", null, sort), label: "Week" },
          { href: staffPerformanceHref("month", null, sort), label: "Month" },
        ]}
      />
      <nav aria-label={`Choose the ${unit}`} className="flex flex-wrap items-center gap-2">
        {range.prevStart ? (
          <Button asChild variant="outline" size="sm" className="min-h-11 md:min-h-8">
            <Link href={href(range.prevStart)} data-testid="staff-performance-prev">
              <ChevronLeft aria-hidden="true" />
              Previous {unit}
            </Link>
          </Button>
        ) : null}
        {range.nextStart ? (
          <Button asChild variant="outline" size="sm" className="min-h-11 md:min-h-8">
            <Link href={href(range.nextStart)} data-testid="staff-performance-next">
              Next {unit}
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        ) : null}
        {range.isDefault ? null : (
          <Button asChild variant="ghost" size="sm" className="min-h-11 md:min-h-8">
            <Link href={href()}>Last full {unit}</Link>
          </Button>
        )}
      </nav>
    </div>
  );
}
