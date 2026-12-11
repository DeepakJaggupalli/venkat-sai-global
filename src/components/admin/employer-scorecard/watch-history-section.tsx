import { History } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import { Timeline } from "@/components/shared/timeline";
import { formatDate } from "@/lib/format";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";
import { EMPLOYER_WATCH_PATH, WATCH_LEVEL_LABELS, WATCH_LEVEL_TONE, WATCH_REASON_LABELS, WATCH_SOURCE_LABELS } from "@/modules/employer-watch/constants";
import { employerWatchCardHref } from "@/modules/employer-watch/links";

const FORMER = "a former team member";

/**
 * Every watch-list flag of the employer: level, reason, where it came from, who added and cleared it and when. Never
 * the details or the clear reason: they stay on the employer page (orgs.view), which the link opens.
 */
export function WatchHistorySection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { watch, can, organization, timeZone } = scorecard;
  if (!watch) return null;
  const link = can.openEmployer ? { href: employerWatchCardHref(organization.id), label: "See the facts on the employer page" } : { href: EMPLOYER_WATCH_PATH, label: "Open the watch list" };
  return (
    <SectionCard id="scorecard-watch" title="Watch list history" icon={<History />} description="Flags staff added for this employer, newest first. The facts behind each flag are on the employer page.">
      <Timeline
        label="Watch list history"
        timeZone={timeZone}
        timeFormat="absolute"
        emptyTitle="Never on the watch list"
        emptyDescription="No flag was ever added for this employer."
        items={watch.history.map((f) => ({
          id: f.id,
          title: `${WATCH_LEVEL_LABELS[f.level]} · ${WATCH_REASON_LABELS[f.reason]}`,
          at: f.createdAt,
          actor: { name: f.flaggedByName ?? FORMER },
          tone: f.clearedAt ? "neutral" : WATCH_LEVEL_TONE[f.level],
          note: `${WATCH_SOURCE_LABELS[f.source]} · ${f.clearedAt ? `cleared by ${f.clearedByName ?? FORMER} on ${formatDate(f.clearedAt, { timeZone })}` : "still active"}`,
        }))}
      />
      <p className="mt-3 text-sm">
        <Link href={link.href} className="font-medium underline underline-offset-4">
          {link.label}
        </Link>
      </p>
    </SectionCard>
  );
}
