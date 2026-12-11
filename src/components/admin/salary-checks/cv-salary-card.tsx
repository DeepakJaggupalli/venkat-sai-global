import { unstable_rethrow } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { SectionCard } from "@/components/shared/section-card";
import type { SalaryCheckAnswer } from "@/db/schema/salary-checks";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan, type StaffContext } from "@/modules/identity/authz";
import { recordSalaryAnswerAction } from "@/modules/salary-checks/actions";
import { salaryChecksOn, salaryHistoryForCv, type CvSalaryHistory, type SalaryCheckItem } from "@/modules/salary-checks/queries";
import { isProblemMonth, isSalaryProblem, SALARY_ANSWER_LABELS, SALARY_ANSWER_VALUES, STOP_REASON_TEXT, watchReasonFor } from "@/modules/salary-checks/rules";

import { ResolveSalaryCheckForm, SalaryAnswerSource, SalaryMonthBadges, SalaryResolution } from "./salary-problem-row";
import { SalaryWatchListLink } from "./watch-list-link";

const PROBLEM_ANSWERS = SALARY_ANSWER_VALUES.filter(isSalaryProblem);

/** "Record what the worker said" for a waiting or unanswered month, or "Record a problem from a call" for an on-time one. */
function RecordAnswer({ item }: { item: SalaryCheckItem }) {
  const problemOnly = item.status === "ok";
  const answers: SalaryCheckAnswer[] = problemOnly ? PROBLEM_ANSWERS : SALARY_ANSWER_VALUES;
  return (
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">{problemOnly ? "Record a problem from a call" : "Record what the worker said"}</summary>
      <div className="mt-3">
        <ActionForm
          action={recordSalaryAnswerAction}
          hidden={{ id: item.id }}
          submitLabel="Record answer"
          submitVariant="outline"
          testId="salary-record-form"
          fields={[
            { name: "answer", label: "What the worker said", kind: "select", required: true, options: answers.map((value) => ({ value, label: SALARY_ANSWER_LABELS[value] })) },
            { name: "comment", label: "Their words", kind: "textarea", optional: true, rows: 2, hint: "No amounts, bank or card details.", placeholder: "For example: the salary for two months is still not paid" },
          ]}
        />
      </div>
    </details>
  );
}

function MonthItem({ item, ctx, canRecord }: { item: SalaryCheckItem; ctx: StaffContext; canRecord: boolean }) {
  const reason = isProblemMonth(item) ? watchReasonFor(item.answer) : null;
  return (
    <li className="space-y-2 py-3" data-testid="cv-salary-month">
      <SalaryMonthBadges item={item} />
      <SalaryAnswerSource item={item} />
      {item.comment ? <p className="rounded-lg bg-surface-subtle p-3 whitespace-pre-line">“{item.comment}”</p> : null}
      {item.status === "open" ? <ResolveSalaryCheckForm id={item.id} /> : <SalaryResolution item={item} />}
      {reason ? <SalaryWatchListLink ctx={ctx} cvSubmissionId={item.cvSubmissionId} organizationId={item.organizationId} employer={item.employer} reason={reason} /> : null}
      {canRecord && (item.status === "waiting" || item.status === "no_answer" || item.status === "ok") ? <RecordAnswer item={item} /> : null}
    </li>
  );
}

/**
 * "Monthly salary checks" on the CV page (candidates.manage only: the worker's words can be sensitive): why the
 * worker is or is not asked, each month with its answer, the follow-up and "Record what the worker said". Nothing for
 * a CV that never had a month and is not Departed, nothing while switched off without months, and nothing if loading
 * fails. Recording needs the checks switched on; open items can be resolved after they are switched off.
 */
export async function CvSalaryChecksCard({ cvSubmissionId }: { cvSubmissionId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.manage")) return null;
  let data: CvSalaryHistory | null;
  let on: boolean;
  try {
    [data, on] = await Promise.all([salaryHistoryForCv(ctx, cvSubmissionId), salaryChecksOn()]);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV salary checks card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data || (!data.rows.length && (!on || data.cv.status !== "departed"))) return null;
  const { rows } = data;
  const answered = rows.filter((r) => r.answer !== null).length;
  const problems = rows.filter(isProblemMonth).length;
  const asking = !on ? "Monthly salary checks are switched off." : data.stopReason ? STOP_REASON_TEXT[data.stopReason] : `Asked on day ${data.day} of each month about the month before.`;

  return (
    <SectionCard title="Monthly salary checks" description="Did the worker receive their full salary on time? Asked each month while they work abroad. Only staff see the answers.">
      <div className="space-y-3 text-sm" data-testid="cv-salary-checks">
        <p className="text-foreground">{rows.length ? `${rows.length} ${rows.length === 1 ? "month" : "months"} asked, ${answered} answered, ${problems} with a problem.` : "No month asked yet."}</p>
        <p className="text-muted-foreground" data-testid="cv-salary-asking">
          {asking}
        </p>
        {rows.length ? (
          <ul className="divide-y divide-border border-t border-border">
            {rows.map((item) => (
              <MonthItem key={item.id} item={item} ctx={ctx} canRecord={on} />
            ))}
          </ul>
        ) : null}
      </div>
    </SectionCard>
  );
}
