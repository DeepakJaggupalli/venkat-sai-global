import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { listStaffOptions } from "@/components/admin/queries";
import { Callout } from "@/components/shared/callout";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Label } from "@/components/ui/label";
import type { SkillAssessmentResult } from "@/db/schema/training";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { TRADE_TEST_SKIP_LABELS } from "@/modules/training/batch-days-rules";
import { scheduleBatchTradeTestsAction } from "@/modules/training/batch-days-actions";
import { listBatchTradeTests, type BatchTradeTestRow } from "@/modules/training/batch-trade-tests";
import { listAssessmentCentres } from "@/modules/training/centres";

import { isUuid, orNotFound, staffTimeZone } from "../../../../pipeline/_shared/server";
import { StaffForm } from "../../../../pipeline/_shared/staff-form";
import { humanize, statusTone } from "../../../../pipeline/_shared/status";
import { BatchSectionHeader } from "../_components/batch-section-header";
import { ResultsGrid, type ResultsGridRow } from "./results-grid";

export const metadata: Metadata = { title: "Trade test · Batch · Training" };

const RESULT_LABELS: Record<SkillAssessmentResult, string> = { pending: "Waiting", pass: "Pass", fail: "Not passed", retest: "Retest" };

function resultTone(result: SkillAssessmentResult): "success" | "danger" | "warning" | "neutral" {
  return result === "pass" ? "success" : result === "fail" ? "danger" : result === "retest" ? "warning" : "neutral";
}

/** /admin/training/batches/[id]/trade-test: schedule the final Venkat Sai trade test for the batch and record results. */
export default async function BatchTradeTestPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff(["training.view", "training.manage", "recruitment.assessments"], "any");
  await requireFeature("training.batch_attendance");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { batch, course, rows } = await orNotFound(listBatchTradeTests(staff, id));
  if (batch.organizationId !== null) notFound();
  const canAssess = staffCan(staff, "recruitment.assessments");
  const canSetResult = staffCan(staff, "training.manage");
  const live = batch.status !== "cancelled";
  const [centres, assessors] = canAssess && live ? await Promise.all([listAssessmentCentres(staff), listStaffOptions({ permission: "recruitment.assessments" })]) : [[], []];
  const tz = batch.timezone || staffTimeZone(staff);
  const gridRows: ResultsGridRow[] = rows.flatMap((r) =>
    r.test && (r.test.status === "scheduled" || (r.test.status === "completed" && r.test.result !== "pending"))
      ? [
          {
            assessmentId: r.test.id,
            code: r.test.code,
            name: r.name,
            editable: r.test.status === "scheduled",
            publishable: r.test.status === "completed" && !r.test.resultPublishedAt,
            applyCourseResult: canSetResult && r.courseResultDue !== null,
            recordedLabel: r.test.status === "completed" ? `${RESULT_LABELS[r.test.result]}${r.test.resultPublishedAt ? " (published)" : " (not published)"}` : null,
            maxScore: r.test.maxScore,
            note: r.courseResultDue
              ? canSetResult
                ? "The course result is not updated yet. Save to update it."
                : "The course result is not updated yet. Someone who manages training can save this grid to update it."
              : r.test.status === "completed" && r.test.resultPublishedAt
                ? "Change it on the test's own page."
                : null,
          },
        ]
      : [],
  );

  const pickList = (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-medium">Trainees</legend>
      <p className="mb-2 text-xs text-muted-foreground">Each trainee gets their own test and a notification. Someone whose last attempt was not passed gets a retest.</p>
      <ul className="space-y-1.5">
        {rows.map((r) => {
          const fieldId = `tt-${r.enrolmentId}`;
          const skip = r.plan.action === "skip" ? TRADE_TEST_SKIP_LABELS[r.plan.reason] : null;
          return (
            <li key={r.enrolmentId} className="flex items-start gap-2.5">
              <input id={fieldId} type="checkbox" name="enrolmentIds[]" value={r.enrolmentId} className="mt-1 size-4 accent-teal" defaultChecked={!skip} disabled={!!skip} />
              <Label htmlFor={fieldId} className="grid gap-0.5 font-normal">
                <span className="font-medium">{r.name}</span>
                {skip || r.plan.action === "retest" ? <span className="text-xs text-muted-foreground">{skip ? `Skipped: ${skip}` : "Retest"}</span> : null}
              </Label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );

  return (
    <div className="space-y-6">
      <BatchSectionHeader staff={staff} batch={batch} course={course} section="Trade test" />

      <Callout tone="info" title="A Venkat Sai assessment">
        The final trade test is a Venkat Sai practical assessment, never an accredited certification. Trainees never pay for a trade test linked to a job.
      </Callout>

      {canAssess && live ? (
        <SectionCard title="Schedule the final trade test" description={batch.trade ? `Trade: ${batch.trade}` : undefined}>
          {!batch.trade ? (
            <Callout tone="warning" title="Set the batch's trade first">
              The trade is printed on each trainee&apos;s test.{" "}
              <Link href={`/admin/training/batches/${batch.id}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                Open the batch overview
              </Link>{" "}
              and fill in Trade and timetable.
            </Callout>
          ) : !rows.length ? (
            <EmptyState size="sm" variant="plain" title="No trainees yet" description="Add learners to the batch first." />
          ) : (
            <StaffForm
              action={scheduleBatchTradeTestsAction}
              hidden={{ batchId: batch.id }}
              sendTimeZone
              columns={2}
              submitLabel="Schedule trade tests"
              testId="schedule-trade-tests-form"
              fields={[
                { name: "scheduledAtLocal", label: "Date and time", kind: "datetime-local", required: true, hint: "At the centre, in the time zone below." },
                { name: "timezone", label: "Time zone", optional: true, defaultValue: tz, hint: "IANA name, e.g. Asia/Kolkata." },
                { name: "assessmentCentreId", label: "Assessment centre", kind: "search-select", optional: true, allowClear: true, options: centres.filter((c) => c.isActive).map((c) => ({ value: c.id, label: `${c.name}, ${c.city}` })) },
                { name: "location", label: "Or other venue", optional: true, maxLength: 300 },
                { name: "process", label: "Process", optional: true, placeholder: "e.g. GTAW root + SMAW fill", maxLength: 120 },
                { name: "position", label: "Position", optional: true, placeholder: "e.g. 6G", maxLength: 60 },
                { name: "standardReference", label: "Procedure / standard reference", optional: true, placeholder: "e.g. WPS-012", hint: "A reference for the procedure followed. It does not imply an external certification.", maxLength: 200 },
                { name: "materialDetails", label: "Material details", optional: true, maxLength: 500 },
                { name: "assessorUserId", label: "Assessor (team member)", kind: "search-select", optional: true, allowClear: true, options: assessors },
                { name: "assessorName", label: "Or external assessor name", optional: true, maxLength: 120 },
                { name: "maxScore", label: "Maximum score", kind: "number", optional: true, min: 0.01, step: "0.01" },
              ]}
            >
              {pickList}
            </StaffForm>
          )}
        </SectionCard>
      ) : null}

      {canAssess && gridRows.length ? (
        <SectionCard title="Record results" description="Choose a result for each trainee who took the test, then save. Tick Publish when the results are final.">
          <ResultsGrid batchId={batch.id} rows={gridRows} />
        </SectionCard>
      ) : null}

      <SectionCard title="Trainees and their trade tests" flush>
        <DataTable<BatchTradeTestRow>
          caption="Final trade test of each trainee"
          rows={rows}
          getRowId={(r) => r.enrolmentId}
          columns={[
            { id: "name", header: "Trainee", primary: true, cell: (r) => <span className="font-medium">{r.name}</span> },
            {
              id: "test",
              header: "Test",
              cell: (r) =>
                r.test ? (
                  canAssess || staffCan(staff, "recruitment.view") ? (
                    <Link href={`/admin/assessments/${r.test.id}`} className="font-mono text-xs text-teal-strong underline-offset-4 hover:underline">
                      {r.test.code}
                    </Link>
                  ) : (
                    <span className="font-mono text-xs">{r.test.code}</span>
                  )
                ) : (
                  "Not scheduled"
                ),
            },
            { id: "when", header: "Date", hideOnMobile: true, cell: (r) => (r.test ? <DateText value={r.test.scheduledAt} mode="datetime" timeZone={tz} /> : "—") },
            { id: "status", header: "Status", cell: (r) => (r.test ? <StatusBadge size="sm" tone={statusTone(r.test.status)}>{humanize(r.test.status)}</StatusBadge> : "—") },
            {
              id: "result",
              header: "Result",
              cell: (r) =>
                r.test && r.test.result !== "pending" ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge size="sm" tone={resultTone(r.test.result)}>
                      {RESULT_LABELS[r.test.result]}
                    </StatusBadge>
                    {r.test.score !== null && r.test.maxScore !== null ? <span className="text-xs text-muted-foreground">{`${r.test.score} / ${r.test.maxScore}`}</span> : null}
                    {r.test.resultPublishedAt ? null : <span className="text-xs text-muted-foreground">Not published</span>}
                  </span>
                ) : (
                  "—"
                ),
            },
          ]}
          empty={<EmptyState size="sm" variant="plain" title="No trainees yet" />}
        />
      </SectionCard>
    </div>
  );
}
