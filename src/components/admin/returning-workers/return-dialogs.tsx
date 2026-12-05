import { Pencil, RotateCcw, XCircle } from "lucide-react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { closeReturnAction, reopenReturnAction, saveReturnAction } from "@/modules/returning-workers/actions";

import { closeFields, returnFields, type ReturnFieldValues } from "./return-fields";

/** Edit, close and reopen dialogs shared by the Returning workers list and the CV page card (server components). */

export function EditReturnDialog({ cvSubmissionId, values, countries, who }: { cvSubmissionId: string; values: ReturnFieldValues; countries: SelectOption[]; who: string }) {
  return (
    <ActionDialog
      title="Change the details"
      description="Record what the worker told you on a call or in a visit. Saving a new contract end date sends the reminder again."
      size="lg"
      trigger={
        <Button size="sm" variant="outline" data-testid="return-edit">
          <Pencil aria-hidden="true" />
          Edit<span className="sr-only"> {who}</span>
        </Button>
      }
    >
      <ActionForm action={saveReturnAction} hidden={{ cvSubmissionId }} submitLabel="Save" columns={2} fields={returnFields(values, countries)} testId="return-edit-form" />
    </ActionDialog>
  );
}

export function CloseReturnDialog({ id, newer, who }: { id: string; newer: { id: string; code: string; status: CvSubmissionStatus }[]; who: string }) {
  return (
    <ActionDialog
      title="Close this record"
      description="Choose what happened. A redeployed worker's new job is always a new application (Send your CV), so link it here when you have it."
      trigger={
        <Button size="sm" variant="outline" data-testid="return-close">
          <XCircle aria-hidden="true" />
          Close<span className="sr-only"> {who}</span>
        </Button>
      }
    >
      <ActionForm action={closeReturnAction} hidden={{ id }} submitLabel="Close record" fields={closeFields(newer)} testId="return-close-form" />
    </ActionDialog>
  );
}

export function ReopenReturnDialog({ id, today, who }: { id: string; today: string; who: string }) {
  return (
    <ActionDialog
      title="Reopen as available"
      description="The worker is looking for work again. The record moves to the Available list."
      trigger={
        <Button size="sm" variant="outline" data-testid="return-reopen">
          <RotateCcw aria-hidden="true" />
          Reopen<span className="sr-only"> {who}</span>
        </Button>
      }
    >
      <ActionForm
        action={reopenReturnAction}
        hidden={{ id }}
        submitLabel="Reopen"
        fields={[{ name: "availableFrom", label: "Can start from", kind: "date", required: true, defaultValue: today, hint: "From 30 days ago to a year ahead." }]}
        testId="return-reopen-form"
      />
    </ActionDialog>
  );
}
