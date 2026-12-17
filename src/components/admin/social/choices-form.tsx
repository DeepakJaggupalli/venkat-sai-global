"use client";

import { useActionState } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import type { SocialContentType } from "@/modules/social/types";
import { saveSocialChoiceAction } from "@/modules/social/choices-actions";

import { PostToTicks, type SocialTickOption } from "./post-to-ticks";

/** The Posted to card's tick form, before the item is published or approved. */
export function SocialChoicesForm({ sourceType, sourceId, options }: { sourceType: SocialContentType; sourceId: string; options: SocialTickOption[] }) {
  const [state, formAction] = useActionState(saveSocialChoiceAction, null);
  useActionToast(state);
  return (
    <form action={formAction} className="space-y-3" data-testid="social-choices-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="sourceType" value={sourceType} />
      <input type="hidden" name="sourceId" value={sourceId} />
      <PostToTicks options={options} idPrefix={`social-${sourceId}`} />
      <SubmitButton pendingLabel="Saving..." size="sm" variant="outline">
        Save choice
      </SubmitButton>
    </form>
  );
}
