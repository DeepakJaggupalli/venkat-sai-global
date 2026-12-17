"use client";

import { useActionState, useState, type ReactNode } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Textarea } from "@/components/ui/textarea";
import { PUBLIC_TEXT_MAX_LENGTH, type PublicTextLocale } from "@/db/schema/public-text";
import { saveTextAction } from "@/modules/public-text/actions";

/**
 * One text of a public page in one language: a textarea with Save draft (content.edit) and Publish (content.publish).
 * The textarea starts from the draft, else the live override, else the code text. Revert and Discard are passed in
 * as `extra` (one-click actions rendered by the page).
 */
export function PublicTextEditor({
  scope,
  textKey,
  locale,
  languageName,
  startValue,
  placeholders,
  locked,
  canEdit,
  canPublish,
  extra,
}: {
  scope: string;
  textKey: string;
  locale: PublicTextLocale;
  languageName: string;
  startValue: string;
  placeholders: string[];
  locked: boolean;
  canEdit: boolean;
  canPublish: boolean;
  extra?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(saveTextAction, null);
  const [clicked, setClicked] = useState<"draft" | "publish">("draft");
  useActionToast(state);

  const hints: string[] = [];
  if (placeholders.length) hints.push(`Keep ${placeholders.map((p) => `{${p}}`).join(", ")}: the page fills them in.`);
  if (locked) hints.push("This line carries the promise that workers never pay a fee: change the wording only, never the promise.");

  return (
    <div className="space-y-2">
      <form action={formAction} onResetCapture={keepFormValues} className="space-y-2" data-testid="public-text-editor" data-locale={locale}>
        <input type="hidden" name="scope" value={scope} />
        <input type="hidden" name="key" value={textKey} />
        <input type="hidden" name="locale" value={locale} />
        <FormErrorAlert state={state} />
        <FormField label={`New ${languageName} text`} name="value" state={state} hint={hints.length ? hints.join(" ") : undefined} required>
          <Textarea defaultValue={startValue} rows={3} maxLength={PUBLIC_TEXT_MAX_LENGTH} lang={locale} dir="ltr" />
        </FormField>
        <div className="flex flex-wrap gap-2">
          {canEdit ? (
            <SubmitButton name="intent" value="draft" variant="outline" size="sm" pending={pending} indicator={clicked === "draft"} pendingLabel="Saving…" onClick={() => setClicked("draft")}>
              Save draft
            </SubmitButton>
          ) : null}
          {canPublish ? (
            <SubmitButton name="intent" value="publish" size="sm" pending={pending} indicator={clicked === "publish"} pendingLabel="Publishing…" onClick={() => setClicked("publish")}>
              Publish
            </SubmitButton>
          ) : null}
        </div>
      </form>
      {extra ? <div className="flex flex-wrap gap-2">{extra}</div> : null}
    </div>
  );
}
