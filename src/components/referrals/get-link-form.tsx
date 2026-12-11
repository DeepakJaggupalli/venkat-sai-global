"use client";

import { useActionState, useMemo } from "react";

import { FormErrorAlert } from "@/components/shared/form";
import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";
import type { ActionResult, ActionState } from "@/lib/actions";
import type { WorkerLinkResult } from "@/modules/referrals/attribution";

import { localisedReferFailure, type GetLinkLabels } from "./labels";
import { ShareLinkBox } from "./share-link-box";

/**
 * "Get my link": one button (no fields) for the People Portal or the check-in link (each passes its own action and
 * hidden fields). On success the link replaces the form and takes focus; errors show in the worker's language.
 */
export function GetLinkForm({
  action,
  hidden = {},
  labels,
  idPrefix,
}: {
  action: (prev: ActionState<WorkerLinkResult>, formData: FormData) => Promise<ActionResult<WorkerLinkResult>>;
  hidden?: Record<string, string>;
  labels: GetLinkLabels;
  idPrefix: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  // Same object until the result changes, so the alert does not take focus again while a new try is sending.
  const failure = useMemo(() => localisedReferFailure(state, labels.errors), [state, labels.errors]);

  if (state?.ok && state.data) {
    return <ShareLinkBox url={state.data.url} code={state.data.code} whatsappHref={state.data.whatsappHref} labels={labels.share} announce idPrefix={idPrefix} />;
  }

  return (
    <form action={formAction} className="space-y-3" data-testid="worker-referral-get-link">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <FormErrorAlert state={failure} />
      <button type="submit" disabled={pending} aria-disabled={pending} className={CONTACT_BUTTON_STYLES.call}>
        {pending ? labels.sending : labels.button}
      </button>
    </form>
  );
}
