import { Banknote, FileSignature } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { SALARY_CHECK_PROBLEM_ANSWERS } from "@/db/schema/salary-checks";
import { CONTRACT_ANSWER_LABELS, CONTRACT_ANSWER_VALUES, CONTRACT_OUTCOME_LABELS, CONTRACT_OUTCOME_VALUES, CONTRACT_PROBLEMS_PATH, CONTRACT_STATUS_LABELS } from "@/modules/contract-checks/rules";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";
import { SALARY_ANSWER_LABELS, SALARY_CHECKS_PATH } from "@/modules/salary-checks/rules";

const LINK = "font-medium underline underline-offset-4";

/**
 * Contract checks of workers placed with the employer: answers, open items and outcomes for every viewer, and the
 * latest No / Not sure answers per worker (CV code, answer and outcome; never the worker's comment or the staff note)
 * only for candidates.manage, like the contract problems page.
 */
export function ContractSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { contracts, can, thresholds, timeZone } = scorecard;
  if (!contracts) return null;
  const outcomes = CONTRACT_OUTCOME_VALUES.filter((o) => contracts.outcomes[o]);
  return (
    <SectionCard id="scorecard-contracts" title="Contract checks" icon={<FileSignature />} description="Whether the job and pay matched the contract, as workers placed with this employer told us.">
      <div className="space-y-4">
        <KeyValueList
          columns={2}
          dense
          items={[
            ...CONTRACT_ANSWER_VALUES.map((a) => ({ key: a, label: CONTRACT_ANSWER_LABELS[a], value: contracts.answers[a] })),
            { label: "Open", value: contracts.open },
            { label: `Closed as Not fixed in the last ${thresholds.lookbackMonths} months`, value: contracts.notFixedInWindow },
            { label: "Outcomes", value: outcomes.length ? outcomes.map((o) => `${CONTRACT_OUTCOME_LABELS[o]}: ${contracts.outcomes[o]}`).join(" · ") : "None recorded", fullWidth: true },
          ]}
        />
        {contracts.recent?.length ? (
          <div>
            <p className="text-sm font-medium text-foreground">Latest answers that were not the same</p>
            <ul className="mt-2 divide-y divide-border text-sm" data-testid="scorecard-contract-recent">
              {contracts.recent.map((r) => (
                <li key={r.id} className="py-2">
                  {can.openCv ? (
                    <Link href={`/admin/cv-submissions/${r.cv.id}`} className={LINK}>
                      CV {r.cv.code}
                    </Link>
                  ) : (
                    <span className="font-medium">CV {r.cv.code}</span>
                  )}
                  <span className="text-muted-foreground">
                    {" "}
                    · {CONTRACT_ANSWER_LABELS[r.answer]} · <DateText value={r.answeredAt} timeZone={timeZone} /> · {r.outcome ? CONTRACT_OUTCOME_LABELS[r.outcome] : CONTRACT_STATUS_LABELS[r.status]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {can.manageWorkers ? (
          <p className="text-sm">
            <Link href={CONTRACT_PROBLEMS_PATH} className={LINK}>
              Open contract problems
            </Link>
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}

/** Monthly salary checks that reported a problem (while the salary checks and safety check-ins are both on). */
export function SalarySection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { salary, can, thresholds, organization } = scorecard;
  if (!salary) return null;
  const months = thresholds.lookbackMonths;
  return (
    <SectionCard
      id="scorecard-salary"
      title="Salary checks"
      icon={<Banknote />}
      description="Months workers placed with this employer said their salary came late, did not come or was less. Months staff closed as no real problem are left out."
    >
      <div className="space-y-4">
        <KeyValueList
          columns={2}
          dense
          items={[
            { label: "Problem months, all time", value: salary.problemReports },
            { label: `Problem months, last ${months} months`, value: salary.problemReportsInWindow },
            { label: "Workers, all time", value: salary.workers },
            { label: `Workers, last ${months} months`, value: salary.workersInWindow },
            { label: "Open", value: salary.open },
            ...SALARY_CHECK_PROBLEM_ANSWERS.map((a) => ({ key: a, label: SALARY_ANSWER_LABELS[a], value: salary.byAnswer[a] })),
          ]}
        />
        {can.manageWorkers ? (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link href={`${SALARY_CHECKS_PATH}?show=problems&org=${organization.id}`} className={LINK}>
              Open this employer’s salary problems
            </Link>
            <Link href={`${SALARY_CHECKS_PATH}?show=employers`} className={LINK}>
              Salary checks by employer
            </Link>
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}
