"use client";

import { useActionState, useMemo } from "react";

import { ContractQuestion } from "@/components/checkins/contract-question";
import { localisedFailure, type ContractPromptLabels } from "@/components/checkins/labels";
import { FormErrorAlert } from "@/components/shared/form";
import { Button } from "@/components/ui/button";

import { answerMyContractCheckAction } from "./contract-check-actions";

/** The contract question on the People Portal home; replaced by a thank-you line once sent. */
export function ContractCheckForm({ cvSubmissionId, labels }: { cvSubmissionId: string; labels: ContractPromptLabels }) {
  const [state, action, pending] = useActionState(answerMyContractCheckAction, null);
  // Same object until the result changes, so the error alert does not take focus again while a new try is sending.
  const failure = useMemo(() => localisedFailure(state, labels.errors), [state, labels.errors]);
  if (state?.ok) {
    return (
      <p role="status" className="rounded-2xl bg-surface-subtle p-4 text-sm font-medium text-foreground" data-testid="talent-contract-thanks">
        {state.data?.problem ? labels.thanksProblem : labels.thanksOk}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4" data-testid="talent-contract-form">
      <FormErrorAlert state={failure} />
      <input type="hidden" name="cvSubmissionId" value={cvSubmissionId} />
      <ContractQuestion labels={labels.contract} required idPrefix="talent-contract" className="border-0 p-0" />
      <Button type="submit" disabled={pending}>
        {pending ? labels.sending : labels.send}
      </Button>
    </form>
  );
}
