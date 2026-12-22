import { SpecRows } from "@/components/employer/look/spec-rows";
import { EmptyState } from "@/components/shared/empty-state";
import { SalaryRangeText } from "@/components/shared/money-text";
import type { PartnerAssignmentView } from "@/modules/recruitment/partner-queries";

type RoleLine = PartnerAssignmentView["requirementLines"][number];

function experienceText(line: RoleLine): string | null {
  if (line.experienceMinYears === null && line.experienceMaxYears === null) return null;
  return `${line.experienceMinYears ?? 0}${line.experienceMaxYears !== null ? `–${line.experienceMaxYears}` : "+"} years`;
}

/**
 * Partner Portal new look: the roles of an assigned requirement as spec-sheet rows (experience, qualification, salary
 * with its currency as the employer gave it, skills). Same fields as the previous page; nothing is inferred.
 */
export function RequirementRoles({ lines }: { lines: readonly RoleLine[] }) {
  if (!lines.length) return <EmptyState size="sm" variant="plain" title="No role breakdown" description="See the instructions and the target job for what is needed." />;
  return (
    <ul className="space-y-6">
      {lines.map((line, i) => (
        <li key={`${line.roleTitle}-${i}`} className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-heading font-semibold text-foreground">{line.roleTitle}</h3>
            <p className="text-sm text-muted-foreground tabular-nums">
              {line.positions} {line.positions === 1 ? "position" : "positions"}
            </p>
          </div>
          <SpecRows
            emptyText="Not specified"
            rows={[
              { key: "experience", label: "Experience", value: experienceText(line) },
              { key: "qualification", label: "Qualification", value: line.qualification },
              {
                key: "salary",
                label: "Salary",
                value: line.salaryCurrency ? <SalaryRangeText minMinor={line.salaryMinMinor} maxMinor={line.salaryMaxMinor} currency={line.salaryCurrency} period={line.salaryPeriod ?? undefined} /> : null,
              },
              { key: "skills", label: "Skills", value: line.requiredSkills.length ? line.requiredSkills.join(", ") : null },
            ]}
          />
        </li>
      ))}
    </ul>
  );
}
