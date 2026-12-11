import { PlaneLanding } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { WORKER_RETURN_OUTCOMES } from "@/db/schema/worker-returns";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";
import { OUTCOME_LABELS, RETURNING_PATH, STATUS_LABELS, STATUS_TONE } from "@/modules/returning-workers/rules";

const LINK = "font-medium underline underline-offset-4";

/**
 * Workers who came back from this employer (information only: there is no structured reason). For candidates.manage,
 * the latest returns with the worker's own words and the staff note, as on the returning-workers page.
 */
export function ReturnsSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { returns, can, timeZone } = scorecard;
  if (!returns) return null;
  const outcomes = WORKER_RETURN_OUTCOMES.filter((o) => returns.outcomes[o]);
  return (
    <SectionCard id="scorecard-returns" title="Returning workers" icon={<PlaneLanding />} description="Workers placed with this employer who told us they are back, or when their contract ends. Shown for information.">
      <div className="space-y-4">
        <KeyValueList
          columns={2}
          dense
          items={[
            { label: "Recorded", value: returns.total },
            { label: "Still abroad (contract end recorded)", value: returns.abroad },
            { label: "Back and looking for work", value: returns.available },
            { label: "Closed", value: returns.closed },
            { label: "Back before the recorded contract end", value: returns.backBeforeContractEnd },
            { label: "Redeployed by us", value: returns.redeployed },
            { label: "Outcomes", value: outcomes.length ? outcomes.map((o) => `${OUTCOME_LABELS[o]}: ${returns.outcomes[o]}`).join(" · ") : "None recorded", fullWidth: true },
          ]}
        />
        {returns.recent?.length ? (
          <div>
            <p className="text-sm font-medium text-foreground">Latest returns</p>
            <ul className="mt-2 space-y-3" data-testid="scorecard-returns-recent">
              {returns.recent.map((r) => (
                <li key={r.id} className="space-y-1 rounded-lg border border-border p-3 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    {can.openCv ? (
                      <Link href={`/admin/cv-submissions/${r.cv.id}`} className={LINK}>
                        CV {r.cv.code}
                      </Link>
                    ) : (
                      <span className="font-medium">CV {r.cv.code}</span>
                    )}
                    <StatusBadge size="sm" tone={STATUS_TONE[r.status]}>
                      {STATUS_LABELS[r.status]}
                    </StatusBadge>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.returnedOn ? (
                      <>
                        Back on <DateText value={r.returnedOn} dateOnly />
                      </>
                    ) : (
                      "Return date not recorded"
                    )}
                    {r.contractEndsOn ? (
                      <>
                        {" "}
                        · contract ends <DateText value={r.contractEndsOn} dateOnly />
                      </>
                    ) : null}
                    {r.outcome ? ` · ${OUTCOME_LABELS[r.outcome]}` : null} · updated <DateText value={r.updatedAt} timeZone={timeZone} />
                  </p>
                  {r.workerNote ? (
                    <p className="whitespace-pre-line">
                      <span className="font-medium">In their words: </span>
                      {r.workerNote}
                    </p>
                  ) : null}
                  {r.staffNote ? (
                    <p className="whitespace-pre-line">
                      <span className="font-medium">Staff note: </span>
                      {r.staffNote}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {can.manageWorkers ? (
          <p className="text-sm">
            <Link href={RETURNING_PATH} className={LINK}>
              Open returning workers
            </Link>
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}
