"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/actions";
import { connectTelegramBotAction } from "@/modules/telegram-alerts/actions";

/** Paste the bot token from @BotFather. The token is typed fresh every time: the saved one never comes back. */
export function ConnectBotForm({ connected }: { connected: boolean }) {
  const router = useRouter();
  const [state, formAction] = useActionState<ActionState<undefined>, FormData>(connectTelegramBotAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  return (
    <form action={formAction} noValidate className="space-y-4" autoComplete="off" data-testid="telegram-alerts-connect">
      <FormErrorAlert state={state} />
      <FormField
        label="Bot token"
        name="botToken"
        required
        hint="In Telegram, open @BotFather, send /newbot (or /token for an existing bot) and copy the token. It is saved encrypted and never shown again."
        state={state}
      >
        <Input type="password" autoComplete="off" spellCheck={false} maxLength={100} />
      </FormField>
      <SubmitButton pendingLabel="Connecting…">{connected ? "Replace the bot" : "Connect the bot"}</SubmitButton>
    </form>
  );
}
