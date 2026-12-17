"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { saveCaptionTemplatesAction } from "@/modules/social/caption-actions";
import {
  BUILT_IN_CAPTION_TEMPLATES,
  CAPTION_CONTENT_TYPES,
  CAPTION_LIMITS,
  CAPTION_TEMPLATE_MAX,
  CAPTION_TYPE_LABELS,
  fillCaption,
  valuesForType,
  type CaptionValues,
} from "@/modules/social/caption-templates";
import type { SocialContentType } from "@/modules/social/types";

type Props = {
  /** Saved templates (only the types with their own text). */
  saved: Partial<Record<SocialContentType, string>>;
  /** Facts of the newest published requirement poster, for the previews; null = no preview. */
  preview: CaptionValues | null;
  canEdit: boolean;
};

/**
 * One template per content type with a live preview made by the same code that writes the real captions. "Use
 * built-in" puts the standard text back; saving the standard text keeps no copy of it.
 */
export function CaptionTemplatesForm({ saved, preview, canEdit }: Props) {
  const router = useRouter();
  const [texts, setTexts] = useState<Record<SocialContentType, string>>(
    () => Object.fromEntries(CAPTION_CONTENT_TYPES.map((type) => [type, saved[type] ?? BUILT_IN_CAPTION_TEMPLATES[type]])) as Record<SocialContentType, string>,
  );
  const [state, formAction] = useActionState(saveCaptionTemplatesAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-6" data-testid="caption-templates-form">
      <FormErrorAlert state={state} />
      {CAPTION_CONTENT_TYPES.map((type) => {
        const text = texts[type];
        const builtIn = text.trim() === BUILT_IN_CAPTION_TEMPLATES[type];
        const caption = preview ? fillCaption(text.trim() ? text : BUILT_IN_CAPTION_TEMPLATES[type], valuesForType(type, preview), CAPTION_LIMITS.instagram) : null;
        return (
          <div key={type} className="space-y-2 border-b border-border pb-6 last:border-b-0 last:pb-0" data-testid={`caption-template-${type}`}>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={builtIn ? "neutral" : "info"} dot={false} size="sm">
                {builtIn ? "Built-in" : "Your own"}
              </StatusBadge>
              {canEdit && !builtIn ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setTexts((prev) => ({ ...prev, [type]: BUILT_IN_CAPTION_TEMPLATES[type] }))} data-testid={`caption-reset-${type}`}>
                  <RotateCcw aria-hidden="true" />
                  Use built-in
                </Button>
              ) : null}
            </div>
            <FormField label={CAPTION_TYPE_LABELS[type]} name={type} state={state} hint={`Must contain {link}. Up to ${CAPTION_TEMPLATE_MAX} characters.`}>
              <Textarea
                value={text}
                onChange={(e) => setTexts((prev) => ({ ...prev, [type]: e.target.value }))}
                readOnly={!canEdit}
                rows={8}
                maxLength={CAPTION_TEMPLATE_MAX}
                className="font-mono text-sm"
              />
            </FormField>
            {caption !== null ? (
              <details className="rounded-lg border border-border bg-surface-subtle">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Preview with the newest poster ({caption.length} characters)</summary>
                <pre className="px-3 pb-3 font-sans text-sm break-words whitespace-pre-wrap text-foreground">{caption}</pre>
              </details>
            ) : null}
          </div>
        );
      })}
      {canEdit ? <SubmitButton pendingLabel="Saving...">Save caption templates</SubmitButton> : null}
    </form>
  );
}
