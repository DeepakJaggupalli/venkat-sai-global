"use client";

import { FilePlus2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState, type ReactNode } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { DOCUMENT_REQUEST_LANGUAGES } from "@/db/schema/document-requests";
import type { ActionResult, ActionState } from "@/lib/actions";
import { addItemsAction, createDocumentRequestAction } from "@/modules/document-requests/actions";
import { adminRequestHref, LANGUAGE_LABELS, NOTE_MAX } from "@/modules/document-requests/rules";
import type { Subject } from "@/modules/document-requests/schemas";

import { DocumentItemPicker } from "./item-picker";

const FIELD_LABELS: Record<string, string> = { items: "Documents", language: "Language", noteToPerson: "Note to the person" };

/** The first error of the item list (zod reports `items`, `items.0` or `items.0.title`). */
export function itemsError(state: ActionState<unknown> | undefined): string | undefined {
  if (!state || state.ok || !state.fieldErrors) return undefined;
  return Object.entries(state.fieldErrors).find(([name]) => name === "items" || name.startsWith("items."))?.[1]?.[0];
}

/** Language and the note the person sees: shared by the person dialog and the bulk page. */
export function LanguageAndNote({ idPrefix }: { idPrefix: string }) {
  return (
    <>
      <fieldset className="space-y-2" data-field-name="language">
        <legend className="text-sm font-medium">Language of the link page and the WhatsApp text</legend>
        <RadioGroup name="language" defaultValue="en" className="flex flex-wrap gap-4">
          {DOCUMENT_REQUEST_LANGUAGES.map((l) => (
            <div key={l} className="flex items-center gap-2">
              <RadioGroupItem id={`${idPrefix}-language-${l}`} value={l} />
              <Label htmlFor={`${idPrefix}-language-${l}`} className="font-normal">
                {LANGUAGE_LABELS[l]}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      <div className="space-y-1.5" data-field-name="noteToPerson">
        <Label htmlFor={`${idPrefix}-note`}>Note to the person (optional)</Label>
        <Textarea id={`${idPrefix}-note`} name="noteToPerson" rows={3} maxLength={NOTE_MAX} aria-describedby={`${idPrefix}-note-hint`} />
        <p id={`${idPrefix}-note-hint`} className="text-sm text-muted-foreground">
          The person sees this on their page, as you write it. No internal remarks, fees or promises.
        </p>
      </div>
    </>
  );
}

function DialogForm<T>({
  action,
  hidden,
  submitLabel,
  withLanguage,
  initial,
  notice,
  onDone,
}: {
  action: (prev: ActionState<T>, formData: FormData) => Promise<ActionResult<T>>;
  hidden: Record<string, string>;
  submitLabel: string;
  withLanguage: boolean;
  initial?: readonly string[];
  notice?: ReactNode;
  onDone: (result: Extract<ActionResult<T>, { ok: true }>) => void;
}) {
  const [state, formAction] = useActionState(action, null);
  useActionToast(state, { onSuccess: onDone });
  return (
    <form action={formAction} noValidate className="space-y-5" data-testid="drq-form">
      <FormErrorAlert state={state} fieldLabels={FIELD_LABELS} />
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {notice}
      <DocumentItemPicker error={itemsError(state)} initial={initial} />
      {withLanguage ? <LanguageAndNote idPrefix="drq" /> : null}
      <SubmitButton pendingLabel="Saving…" data-testid="drq-submit">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}

/**
 * The request form for one person (a CV or a profile). When the person already has an open request, the documents are
 * added to it (one link per person) and the form says so.
 */
function PersonRequestForm({ subject, openCode, initial, onDone }: { subject: Subject; openCode: string | null; initial?: readonly string[]; onDone: (id: string | null) => void }) {
  return (
    <DialogForm
      action={createDocumentRequestAction}
      hidden={{ subjectKind: subject.kind, subjectId: subject.id }}
      submitLabel={openCode ? "Add to the open request" : "Make the request"}
      withLanguage={!openCode}
      initial={initial}
      notice={
        openCode ? (
          <p className="rounded-lg border border-info/40 bg-info-soft p-3 text-sm text-foreground" data-testid="drq-merge-notice">
            {openCode} is still open, so these documents are added to it and its link works for longer. The person keeps the same link.
          </p>
        ) : null
      }
      onDone={(result) => onDone(result.data?.id ?? null)}
    />
  );
}

/** "Ask for documents" on the CV and profile pages. */
export function AskForDocumentsDialog({ subject, openCode, initial }: { subject: Subject; openCode: string | null; initial?: readonly string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      size="lg"
      title="Ask for documents"
      description="The person gets one private link (no account needed) in the language you choose. Send it on WhatsApp from this page. For travel after a placement, use the mobilisation checklist instead."
      trigger={
        <Button size="sm" data-testid="drq-ask">
          <FilePlus2 aria-hidden="true" />
          Ask for documents
        </Button>
      }
    >
      <PersonRequestForm subject={subject} openCode={openCode} initial={initial} onDone={() => setOpen(false)} />
    </ResponsiveDialog>
  );
}

/** The same form on its own page (/admin/document-requests/new?cv=… or ?candidate=…): after saving, staff land on the request. */
export function NewPersonRequestForm({ subject, openCode }: { subject: Subject; openCode: string | null }) {
  const router = useRouter();
  return <PersonRequestForm subject={subject} openCode={openCode} onDone={(id) => (id ? router.push(adminRequestHref(id)) : router.refresh())} />;
}

/** "Add documents" on the request page (open requests only). */
export function AddItemsDialog({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      size="lg"
      title="Add documents"
      description="The new documents appear on the person's page at once and the link works for longer. Send a WhatsApp message so they know."
      trigger={
        <Button size="sm" variant="outline" data-testid="drq-add-items">
          <FilePlus2 aria-hidden="true" />
          Add documents
        </Button>
      }
    >
      <DialogForm action={addItemsAction} hidden={{ id }} submitLabel="Add documents" withLanguage={false} onDone={() => setOpen(false)} />
    </ResponsiveDialog>
  );
}
