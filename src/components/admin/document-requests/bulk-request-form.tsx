"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { createFromRequirementAction } from "@/modules/document-requests/actions";
import type { BulkSource } from "@/modules/document-requests/queries";
import { ADMIN_PATH, BULK_MAX_PEOPLE } from "@/modules/document-requests/rules";

import { DocumentItemPicker } from "./item-picker";
import { itemsError, LanguageAndNote } from "./request-form";

const FIELD_LABELS: Record<string, string> = { items: "Documents", shortlistId: "Shortlist", decision: "Who", language: "Language", noteToPerson: "Note to the person" };
const SELECT =
  "h-9 w-full max-w-md rounded-md border border-input bg-white px-2 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Ask the people on a requirement's shortlists for the same documents. Each person gets their own request (or the
 * documents join their open one). After saving, staff land on the requirement's send queue.
 */
export function BulkRequestForm({ source, shortlistId }: { source: BulkSource; shortlistId: string | null }) {
  const router = useRouter();
  const [state, formAction] = useActionState(createFromRequirementAction, null);
  useActionToast(state, { onSuccess: () => router.push(`${ADMIN_PATH}?requirement=${source.requirement.id}&show=to_send`) });

  return (
    <form action={formAction} noValidate className="space-y-6" data-testid="drq-bulk-form">
      <FormErrorAlert state={state} fieldLabels={FIELD_LABELS} />
      <input type="hidden" name="requirementId" value={source.requirement.id} />
      <div className="space-y-1.5" data-field-name="shortlistId">
        <Label htmlFor="drq-shortlist">Shortlist</Label>
        <select id="drq-shortlist" name="shortlistId" defaultValue={shortlistId ?? ""} className={SELECT}>
          <option value="">All shortlists of this requirement</option>
          {source.shortlists.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code} {s.title} ({s.people} people, {s.interview} chosen for interview)
            </option>
          ))}
        </select>
      </div>
      <fieldset className="space-y-2" data-field-name="decision">
        <legend className="text-sm font-medium">Who to ask</legend>
        <RadioGroup name="decision" defaultValue="interview" className="space-y-2">
          <div className="flex items-center gap-2">
            <RadioGroupItem id="drq-decision-interview" value="interview" />
            <Label htmlFor="drq-decision-interview" className="font-normal">
              People the employer chose for interview
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem id="drq-decision-all" value="all" />
            <Label htmlFor="drq-decision-all" className="font-normal">
              Everyone on the shortlist
            </Label>
          </div>
        </RadioGroup>
        <p className="text-sm text-muted-foreground">At most {BULK_MAX_PEOPLE} people. People under 18 are left out.</p>
      </fieldset>
      <DocumentItemPicker error={itemsError(state)} />
      <LanguageAndNote idPrefix="drq-bulk" />
      <SubmitButton pendingLabel="Making requests…" data-testid="drq-bulk-submit">
        Make the requests
      </SubmitButton>
    </form>
  );
}
