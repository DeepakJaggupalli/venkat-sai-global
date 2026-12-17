"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Callout } from "@/components/shared/callout";
import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { SearchableSelect, SimpleSelect } from "@/components/shared/selects";
import type { SelectOption } from "@/components/shared/types";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/actions";
import { PAPER_LIMITS } from "@/modules/employer-papers/constants";
import { keepSharedDocumentAction, type KeptDocument } from "@/app/admin/requirements/posters/new/keep-document-action";

/**
 * "Keep with a requirement" form of the shared document card. It does not refresh the page on success, so the poster
 * form below keeps what was prefilled from the shared message; the card shows where the document went instead.
 */
export function KeepDocumentForm({
  token,
  requirements,
  kinds,
  attestations,
}: {
  token: string;
  requirements: SelectOption[];
  kinds: SelectOption[];
  attestations: SelectOption[];
}) {
  const [state, formAction] = useActionState<ActionState<KeptDocument>, FormData>(keepSharedDocumentAction, null);
  useActionToast(state);

  if (state?.ok && state.data) {
    return (
      <Callout tone="success" title={`Kept with ${state.data.code}`}>
        Only Venkat Sai staff can see it.{" "}
        <Link href={`/admin/requirements/${state.data.requirementId}`} className="font-medium underline underline-offset-4">
          Open {state.data.code}
        </Link>{" "}
        to add its dates and reference number.
      </Callout>
    );
  }

  if (!requirements.length) {
    return <p className="text-sm text-muted-foreground">No open requirement to keep it with yet. Add the requirement first, then add the document on its page.</p>;
  }

  return (
    <form action={formAction} noValidate className="space-y-4" aria-label="Keep the document with a requirement">
      <FormErrorAlert state={state} />
      <input type="hidden" name="token" value={token} />
      <FormField label="Requirement" name="requirementId" required state={state}>
        {(field) => <SearchableSelect {...field} options={requirements} placeholder="Choose the requirement" searchPlaceholder="Search by code, title or employer" />}
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Type" name="kind" required state={state}>
          {(field) => <SimpleSelect {...field} options={kinds} defaultValue="demand_letter" />}
        </FormField>
        <FormField label="Attestation" name="attestationStatus" required state={state}>
          {(field) => <SimpleSelect {...field} options={attestations} defaultValue="pending" />}
        </FormField>
      </div>
      <FormField label="Name" name="title" optional state={state} hint="Required for Other paper, e.g. Visa quota approval">
        <Input maxLength={PAPER_LIMITS.title} />
      </FormField>
      <SubmitButton variant="outline" pendingLabel="Keeping…">
        Keep with this requirement
      </SubmitButton>
    </form>
  );
}
