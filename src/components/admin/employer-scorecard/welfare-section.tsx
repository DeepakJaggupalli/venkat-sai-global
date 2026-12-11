import { HeartHandshake, Siren } from "lucide-react";
import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";
import { HELP_KIND_LABELS, HELP_OUTCOME_LABELS, HELP_STATUS_LABELS, HELP_STATUS_TONE } from "@/modules/help-requests/labels";

const LINK = "font-medium underline underline-offset-4";

/** Safety check-in answers from workers placed with the employer (counts only; never the worker's message). */
export function CheckinsSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { checkins, can, thresholds } = scorecard;
  if (!checkins) return null;
  return (
    <SectionCard id="scorecard-checkins" title="Safety check-ins" icon={<HeartHandshake />} description="Answers from workers placed with this employer, all time.">
      <KeyValueList
        columns={2}
        dense
        items={[
          { label: "Check-ins answered", value: checkins.answered },
          { label: "Not paid on time", value: checkins.notPaidOnTime },
          { label: "Not treated well", value: checkins.notTreatedWell },
          { label: `Workers with one of these in the last ${thresholds.lookbackMonths} months`, value: checkins.problemWorkersInWindow },
        ]}
      />
      {can.manageWorkers ? (
        <p className="mt-3 text-sm">
          <Link href="/admin/checkins" className={LINK}>
            Open worker check-ins
          </Link>
        </p>
      ) : null}
    </SectionCard>
  );
}

/**
 * Help requests of workers placed with the employer, per kind; the kinds that count as a problem with the employer are
 * marked. The latest requests (never the message) link to their page for candidates.manage.
 */
export function HelpSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { help, thresholds, timeZone } = scorecard;
  if (!help) return null;
  const months = thresholds.lookbackMonths;
  return (
    <SectionCard
      id="scorecard-help"
      title="Help requests"
      icon={<Siren />}
      description={`Requests from workers whose CV names this employer. ${help.problemWorkersInWindow} ${help.problemWorkersInWindow === 1 ? "worker" : "workers"} with a problem request in the last ${months} months.`}
    >
      {help.kinds.length ? (
        <div className="space-y-4">
          <DataTable
            caption="Help requests by kind"
            bordered={false}
            rows={help.kinds}
            getRowId={(k) => k.kind}
            columns={[
              {
                id: "kind",
                header: "Kind",
                primary: true,
                cell: (k) => (
                  <span className="flex flex-wrap items-center gap-2">
                    {HELP_KIND_LABELS[k.kind]}
                    {k.countsAsProblem ? (
                      <StatusBadge size="sm" tone="warning">
                        Counts as a problem
                      </StatusBadge>
                    ) : null}
                  </span>
                ),
              },
              { id: "window", header: `Last ${months} months`, align: "right", cell: (k) => k.inWindow },
              { id: "all", header: "All time", align: "right", cell: (k) => k.allTime },
              { id: "open", header: "Open", align: "right", cell: (k) => k.open },
            ]}
          />
          {help.recent?.length ? (
            <div>
              <p className="text-sm font-medium text-foreground">Latest requests</p>
              <ul className="mt-2 divide-y divide-border text-sm" data-testid="scorecard-help-recent">
                {help.recent.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <Link href={`/admin/help-requests/${r.id}`} className={LINK}>
                        {r.code}
                      </Link>
                      <span className="text-muted-foreground">
                        {" "}
                        · {HELP_KIND_LABELS[r.kind]} · <DateText value={r.createdAt} timeZone={timeZone} />
                        {r.outcome ? ` · ${HELP_OUTCOME_LABELS[r.outcome]}` : null}
                      </span>
                    </span>
                    <StatusBadge size="sm" tone={HELP_STATUS_TONE[r.status]}>
                      {HELP_STATUS_LABELS[r.status]}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <EmptyState size="sm" variant="plain" title="No help requests" description="No worker placed with this employer has asked for help." />
      )}
    </SectionCard>
  );
}
