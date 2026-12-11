import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatSlotDate } from "@/modules/bookings/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { DECISION_LABELS, DECISION_TONE, SCORES_FEATURES, SCORES_PERMISSION, SHEET_STATE_LABELS, SHEET_STATE_TONE, scoresAdminPath } from "@/modules/interview-scores/constants";
import { listRequirementResults, type RequirementPerson } from "@/modules/interview-scores/queries";
import { averageText, candidateLabel, summaryText } from "@/modules/interview-scores/rules";
import { featureOff } from "@/modules/settings/feature-gate";

/** People shown in the card's table (best average first); the rest are on each day's score sheets page. */
const MAX_PEOPLE = 50;

const byAverage = (a: RequirementPerson, b: RequirementPerson) => (b.average ?? -1) - (a.average ?? -1) || a.date.localeCompare(b.date) || a.number - b.number;

/**
 * "Interview scores" card on /admin/requirements/[id]: the requirement's interview days with their score sheet state
 * and counts, the average per criterion across the days, and everyone scored (average, the employer's decision and
 * whether it is applied). Renders nothing while a switch is off, without recruitment.assessments, or when the
 * requirement has no interview days.
 */
export async function RequirementScoresCard({ ctx, requirement }: { ctx: StaffContext; requirement: { id: string } }) {
  if (!staffCan(ctx, SCORES_PERMISSION) || (await featureOff(...SCORES_FEATURES))) return null;
  const results = await listRequirementResults(ctx, requirement.id);
  if (!results.days.length) return null;
  const people = [...results.people].sort(byAverage).slice(0, MAX_PEOPLE);

  return (
    <SectionCard title="Interview scores" description="What the employer's interviewers scored on this requirement's interview days. Apply each decision on the day's score sheets page.">
      <div className="space-y-5" data-testid="requirement-scores">
        <ul className="divide-y divide-border">
          {results.days.map((d) => (
            <li key={d.slot.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0">
              <div className="min-w-0">
                <Link href={scoresAdminPath(d.slot.id)} className="font-medium text-teal-strong underline underline-offset-4">
                  {formatSlotDate(d.slot.date, "short")}: {d.slot.title}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {d.slot.code}
                  {d.summary ? ` · ${summaryText(d.summary)}` : " · No score sheet yet"}
                </p>
              </div>
              {d.state ? (
                <StatusBadge size="sm" tone={SHEET_STATE_TONE[d.state]} srPrefix="Link:">
                  {SHEET_STATE_LABELS[d.state]}
                </StatusBadge>
              ) : null}
            </li>
          ))}
        </ul>

        {results.criteria.some((c) => c.count) ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Average per criterion</h3>
            <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {results.criteria.map((c) => (
                <div key={c.key} className="flex justify-between gap-3 rounded-lg border border-border px-3 py-2">
                  <dt className="text-muted-foreground">{c.label}</dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    {averageText(c.average)} <span className="font-normal text-muted-foreground">({c.count})</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        {people.length ? (
          <DataTable
            caption="People scored on this requirement's interview days"
            rows={people}
            getRowId={(p) => p.key}
            columns={[
              {
                id: "person",
                header: "Person",
                primary: true,
                cell: (p) => (
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {candidateLabel(p.number)} · {p.trade}
                    </p>
                  </div>
                ),
              },
              {
                id: "day",
                header: "Interview day",
                cell: (p) => (
                  <Link href={scoresAdminPath(p.slotId)} className="text-sm text-teal-strong underline underline-offset-4">
                    {formatSlotDate(p.date, "short")}
                  </Link>
                ),
              },
              { id: "average", header: "Average", align: "right", cell: (p) => <span className="font-semibold tabular-nums">{averageText(p.average)}</span> },
              {
                id: "decision",
                header: "Employer decision",
                cell: (p) =>
                  p.decision ? (
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge size="sm" tone={DECISION_TONE[p.decision]}>
                        {DECISION_LABELS[p.decision]}
                      </StatusBadge>
                      {p.apply === "apply" ? <span className="text-xs font-medium text-warning-strong">Not applied yet</span> : null}
                      {p.apply === "changed" ? <span className="text-xs font-medium text-warning-strong">Changed since applied</span> : null}
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">Not decided</span>
                  ),
              },
            ]}
          />
        ) : null}
        {results.people.length > MAX_PEOPLE ? <p className="text-xs text-muted-foreground">Showing the {MAX_PEOPLE} best averages. Open each day for everyone.</p> : null}
      </div>
    </SectionCard>
  );
}
