import Link from "next/link";

import { SALARY_PERIOD_LABELS } from "@/components/employer/labels";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SalaryRangeText } from "@/components/shared/money-text";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { REQUIREMENT_BENEFIT_OPTIONS, REQUIREMENT_INTERVIEW_METHOD_LABELS } from "@/modules/operations/constants";
import type { EmployerRequirementView } from "@/modules/operations/types";

const benefitLabel = (b: string) => REQUIREMENT_BENEFIT_OPTIONS.find((o) => o.value === b)?.label ?? b;
const yesNo = (v: boolean) => (v ? "Yes" : "No");

/**
 * The previous Employer Portal look of a requirement (switch employer.new_look off): the trades and positions card
 * and the work, conditions and selection card. Salaries keep their own currency.
 */
export function ClassicRequirementCards({ requirement: r, canViewJobs }: { requirement: EmployerRequirementView; canViewJobs: boolean }) {
  return (
    <>
      <SectionCard title="Trades and positions" flush>
        <ul className="divide-y divide-border">
          {r.lines.map((l) => (
            <li key={l.id} className="space-y-1 px-5 py-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                <p className="font-medium text-foreground">{l.roleTitle}</p>
                <p className="text-sm text-muted-foreground">
                  {l.positions} position{l.positions === 1 ? "" : "s"}
                  {l.filledCount ? ` · ${l.filledCount} filled` : ""}
                </p>
              </div>
              <p className="text-sm text-muted-foreground">
                {[
                  l.experienceMinYears !== null || l.experienceMaxYears !== null ? `${l.experienceMinYears ?? 0}–${l.experienceMaxYears ?? "any"} years` : null,
                  l.qualification,
                  l.requiredSkills.length ? l.requiredSkills.join(", ") : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "No further details"}
              </p>
              {l.salaryMinMinor !== null || l.salaryMaxMinor !== null ? (
                <p className="text-sm text-foreground">
                  <SalaryRangeText minMinor={l.salaryMinMinor} maxMinor={l.salaryMaxMinor} currency={l.salaryCurrency} period={l.salaryPeriod ?? undefined} />
                  {l.salaryPeriod ? <span className="sr-only"> {SALARY_PERIOD_LABELS[l.salaryPeriod]}</span> : null}
                </p>
              ) : null}
              {l.notes ? <p className="whitespace-pre-line text-sm text-muted-foreground">{l.notes}</p> : null}
              {l.jobId ? (
                <p className="text-sm">
                  Linked job:{" "}
                  {canViewJobs ? (
                    <Link href={`/employer/jobs/${l.jobId}`} className="font-medium text-teal-strong underline underline-offset-4">
                      {l.jobTitle ?? l.jobCode ?? "View job"}
                    </Link>
                  ) : (
                    (l.jobTitle ?? l.jobCode)
                  )}
                  {l.jobStatus ? (
                    <>
                      {" "}
                      <StatusBadge status={l.jobStatus} domain="job" size="sm" />
                    </>
                  ) : null}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </SectionCard>

      <SectionCard title="Work, conditions and selection">
        <KeyValueList
          columns={2}
          items={[
            { label: "Country of work", value: r.countryCode },
            { label: "Work sites", value: r.locations },
            { label: "Joining by", value: r.joiningBy ? <DateText value={r.joiningBy} dateOnly /> : null },
            { label: "Contract", value: r.contractDurationMonths ? `${r.contractDurationMonths} months` : null },
            { label: "Working hours", value: r.workingHours },
            { label: "Languages", value: r.languageRequirements },
            { label: "Accommodation", value: yesNo(r.accommodationProvided) },
            { label: "Food", value: yesNo(r.foodProvided) },
            { label: "Transport", value: yesNo(r.transportProvided) },
            { label: "Benefits", value: r.benefits.length ? r.benefits.map(benefitLabel).join(", ") : null, fullWidth: true },
            { label: "Interview", value: r.interviewMethod ? REQUIREMENT_INTERVIEW_METHOD_LABELS[r.interviewMethod] : null, hint: r.interviewDetails ?? undefined },
            { label: "Trade test", value: r.assessmentRequired ? "Required" : "Not required", hint: r.assessmentDetails ?? undefined },
            { label: "Documents needed", value: r.documentationRequirements, fullWidth: true },
            { label: "Description", value: r.description ? <span className="whitespace-pre-line">{r.description}</span> : null, fullWidth: true },
          ]}
        />
      </SectionCard>
    </>
  );
}
