import Link from "next/link";

import { salaryPhrase } from "@/components/employer/look/salary";
import { StatusBadge } from "@/components/shared/status-badge";
import { fromMinorUnits } from "@/lib/format";
import type { RequirementLineView } from "@/modules/operations/types";

const major = (minor: number | null, currency: string | null) => (minor !== null && currency ? fromMinorUnits(minor, currency) : null);

function experience(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return `${min} to ${max} years`;
  return min !== null ? `At least ${min} years` : `Up to ${max} years`;
}

/**
 * The trades of a requirement as spec-sheet rows: role, workers and how many are filled (with a thin meter), the
 * salary in its own currency ("AED 1,500 to 1,800 a month"), experience, qualification, skills and the linked job.
 */
export function TradeLines({ lines, canViewJobs }: { lines: RequirementLineView[]; canViewJobs: boolean }) {
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-background">
      {lines.map((l) => {
        const filled = Math.min(l.filledCount ?? 0, l.positions);
        const salary = salaryPhrase(major(l.salaryMinMinor, l.salaryCurrency), major(l.salaryMaxMinor, l.salaryCurrency), l.salaryCurrency, l.salaryPeriod);
        const details = [experience(l.experienceMinYears, l.experienceMaxYears), l.qualification, l.requiredSkills.length ? l.requiredSkills.join(", ") : null].filter(Boolean).join(" · ");
        return (
          <li key={l.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_12rem] sm:gap-6 sm:px-5">
            <div className="min-w-0 space-y-1">
              <p className="font-heading text-base font-semibold text-foreground">{l.roleTitle}</p>
              <p className={salary ? "text-sm font-medium text-foreground tabular-nums" : "text-sm text-muted-foreground"}>{salary ?? "Salary not given"}</p>
              {details ? <p className="text-sm text-muted-foreground">{details}</p> : null}
              {l.notes ? <p className="text-sm whitespace-pre-line text-muted-foreground">{l.notes}</p> : null}
              {l.jobId ? (
                <p className="flex flex-wrap items-center gap-2 pt-1 text-sm">
                  <span className="text-muted-foreground">Linked job:</span>
                  {canViewJobs ? (
                    <Link href={`/employer/jobs/${l.jobId}`} className="font-medium text-teal-strong underline underline-offset-4">
                      {l.jobTitle ?? l.jobCode ?? "View job"}
                    </Link>
                  ) : (
                    <span>{l.jobTitle ?? l.jobCode}</span>
                  )}
                  {l.jobStatus ? <StatusBadge status={l.jobStatus} domain="job" size="sm" /> : null}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5 sm:text-right">
              <p className="text-sm text-foreground tabular-nums">
                <span className="font-heading text-xl font-bold">{l.positions}</span> {l.positions === 1 ? "worker" : "workers"}
              </p>
              <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-border">
                <svg className="block h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 1">
                  <rect width={l.positions > 0 ? (filled / l.positions) * 100 : 0} height="1" className="fill-teal-strong" />
                </svg>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {filled} of {l.positions} filled
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
