import { Ban, Plus } from "lucide-react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { Button } from "@/components/ui/button";
import { addOptOutForCvAction, addOptOutForPhoneAction } from "@/modules/whatsapp-batches/actions";
import { OPT_OUT_REASON_LABELS, OPT_OUT_REASON_VALUES, OPT_OUT_SCOPE_LABELS, OPT_OUT_SCOPE_VALUES } from "@/modules/whatsapp-batches/rules";

/** Opt-out dialogs for the Opt-outs page and the CV page card (server components; the forms are client). */

const CHOICE_FIELDS: AdminFieldSpec[] = [
  {
    name: "scope",
    label: "Stop which messages?",
    kind: "select",
    required: true,
    defaultValue: "all",
    options: OPT_OUT_SCOPE_VALUES.map((v) => ({ value: v, label: OPT_OUT_SCOPE_LABELS[v] })),
    hint: "Job alerts only still lets us send updates about the person's own application.",
  },
  {
    name: "reason",
    label: "Why",
    kind: "select",
    required: true,
    defaultValue: "asked",
    options: OPT_OUT_REASON_VALUES.map((v) => ({ value: v, label: OPT_OUT_REASON_LABELS[v] })),
    hint: "A wrong number always stops all messages.",
  },
];

export function AddNumberOptOutDialog() {
  return (
    <ActionDialog
      title="Add a number to the opt-out list"
      description="Staff batches leave this number out. We keep only a fingerprint of the number and a masked copy (country code and last 4 digits), never the full number."
      trigger={
        <Button size="sm" data-testid="whatsapp-opt-out-add">
          <Plus aria-hidden="true" />
          Add a number
        </Button>
      }
    >
      <ActionForm
        action={addOptOutForPhoneAction}
        submitLabel="Add to the list"
        fields={[{ name: "phone", label: "Mobile number", kind: "tel", required: true, hint: "With the country code, for example +91 or +971." }, ...CHOICE_FIELDS]}
        testId="whatsapp-opt-out-add-form"
      />
    </ActionDialog>
  );
}

export function CvOptOutDialog({ cvSubmissionId }: { cvSubmissionId: string }) {
  return (
    <ActionDialog
      title="Record an opt-out"
      description="This person's number is left out of later WhatsApp batches."
      trigger={
        <Button size="sm" variant="outline" data-testid="whatsapp-cv-opt-out">
          <Ban aria-hidden="true" />
          Record opt-out
        </Button>
      }
    >
      <ActionForm action={addOptOutForCvAction} hidden={{ cvSubmissionId }} submitLabel="Record opt-out" fields={CHOICE_FIELDS} testId="whatsapp-cv-opt-out-form" />
    </ActionDialog>
  );
}
