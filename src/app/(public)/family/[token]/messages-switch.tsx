"use client";

import { useActionState } from "react";

import { FormErrorAlert, SubmitButton } from "@/components/shared/form";

import { setFamilyMessagesAction } from "./actions";

export type MessagesSwitchLabels = { text: string; stop: string; stopped: string; resume: string; errorTitle: string };

/** "Stop messages" / "Start messages again" for this family member (the page and the report button keep working). */
export function MessagesSwitch({ token, lang, stopped: initiallyStopped, labels }: { token: string; lang: string; stopped: boolean; labels: MessagesSwitchLabels }) {
  const [state, action] = useActionState(setFamilyMessagesAction, null);
  const stopped = state?.ok && state.data ? state.data.stopped : initiallyStopped;
  return (
    <form action={action} className="space-y-3" data-testid="family-messages-switch">
      <FormErrorAlert state={state} title={labels.errorTitle} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="stop" value={stopped ? "false" : "true"} />
      <p role="status" className="text-sm text-foreground" data-testid={stopped ? "family-messages-stopped" : "family-messages-on"}>
        {stopped ? labels.stopped : labels.text}
      </p>
      <SubmitButton variant="outline" className="min-h-11">
        {stopped ? labels.resume : labels.stop}
      </SubmitButton>
    </form>
  );
}
