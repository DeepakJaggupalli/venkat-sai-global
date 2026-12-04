import { unstable_rethrow } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { recordContractAnswerAction } from "@/app/admin/checkins/contracts/actions";
import { logger } from "@/lib/logger";
import { CONTRACT_ANSWER_LABELS, CONTRACT_ANSWER_VALUES, isContractProblem, sourceText } from "@/modules/contract-checks/rules";
import { contractCheckForCv, contractChecksOn, type CvContractCheck } from "@/modules/contract-checks/service";
import { getStaffContext, staffCan } from "@/modules/identity/authz";

import { ContractAnswerBadges, ContractResolution, ResolveContractCheckForm } from "./contract-problem-row";
import { WatchListLink } from "./watch-list-link";

/**
 * "Contract check" on the CV page (candidates.manage only: the worker's words can be sensitive). Shows the answer, the
 * follow-up and "Record an answer from a call". Nothing for a CV that is not Departed and has no answer, nothing while
 * the question is switched off and unanswered, and nothing if loading fails.
 */
export async function CvContractCheckCard({ cvSubmissionId }: { cvSubmissionId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.manage")) return null;
  let data: CvContractCheck | null;
  let on: boolean;
  try {
    [data, on] = await Promise.all([contractCheckForCv(ctx, cvSubmissionId), contractChecksOn()]);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV contract check card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  const check = data?.check ?? null;
  if (!data || (!check && (!on || data.cv.status !== "departed"))) return null;
  const answers = check ? CONTRACT_ANSWER_VALUES.filter(isContractProblem) : CONTRACT_ANSWER_VALUES;
  // Recording needs the question switched on; an open item can still be resolved after it is switched off.
  const canRecord = on && (!check || check.status === "ok");

  return (
    <SectionCard title="Contract check" description="Is the job and pay the same as the contract? Asked at each check-in until the worker answers. Only staff see the answer.">
      <div className="space-y-3 text-sm" data-testid="cv-contract-check">
        {check ? (
          <>
            <ContractAnswerBadges item={check} />
            <p className="text-muted-foreground">
              {sourceText(check.source, check.dayMark)} · <DateText value={check.answeredAt} mode="datetime" />
            </p>
            {check.comment ? <p className="rounded-lg bg-surface-subtle p-3 whitespace-pre-line">“{check.comment}”</p> : null}
            {check.status === "open" ? <ResolveContractCheckForm id={check.id} /> : <ContractResolution item={check} />}
            {isContractProblem(check.answer) ? <WatchListLink ctx={ctx} cvSubmissionId={cvSubmissionId} organizationId={check.organizationId} employer={check.employer} /> : null}
          </>
        ) : (
          <p className="text-muted-foreground">{data.hasCheckin ? "Not answered yet: asked at each check-in until the worker answers." : "Not asked yet: the first check-in will ask it."}</p>
        )}
        {canRecord ? (
          <div className="border-t border-border pt-3">
            <p className="mb-2 font-medium text-foreground">Record an answer from a call</p>
            <ActionForm
              action={recordContractAnswerAction}
              hidden={{ cvSubmissionId }}
              submitLabel="Record answer"
              submitVariant="outline"
              testId="contract-record-form"
              fields={[
                { name: "answer", label: "What the worker said", kind: "select", required: true, options: answers.map((value) => ({ value, label: CONTRACT_ANSWER_LABELS[value] })) },
                { name: "comment", label: "Their words", kind: "textarea", optional: true, rows: 2, placeholder: "For example: lower salary than in the offer letter, longer hours" },
              ]}
            />
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
