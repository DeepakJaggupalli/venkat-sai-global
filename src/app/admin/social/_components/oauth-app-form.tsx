"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/actions";
import { saveSocialOAuthAppAction } from "@/modules/social/actions";
import type { SocialOAuthAccount } from "@/modules/social/rules";

const HINTS: Record<SocialOAuthAccount, { clientId: string; clientSecret: string }> = {
  google_business: {
    clientId: "Google Cloud, APIs and services, Credentials: the OAuth client of type Web application. It ends with .apps.googleusercontent.com.",
    clientSecret: "Shown with the client ID (starts with GOCSPX-). This is the app's secret, not your Google password.",
  },
  linkedin: {
    clientId: "LinkedIn developer portal, your app, Auth tab: Client ID.",
    clientSecret: "On the same Auth tab: Primary Client Secret. This is the app's secret, not your LinkedIn password.",
  },
};

/** The app values of an OAuth account. Typed fresh each time: saved values never come back to the browser. */
export function SocialOAuthAppForm({ account, saved }: { account: SocialOAuthAccount; saved: boolean }) {
  const router = useRouter();
  const [state, formAction] = useActionState<ActionState<undefined>, FormData>(saveSocialOAuthAppAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });
  const hints = HINTS[account];

  return (
    <form action={formAction} noValidate className="space-y-4" autoComplete="off">
      <input type="hidden" name="account" value={account} />
      <FormErrorAlert state={state} />
      {saved ? <p className="text-sm text-muted-foreground">The app is saved. Saving new values forgets the current login: you then log in again.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Client ID" name="clientId" required hint={hints.clientId} state={state}>
          <Input autoComplete="off" spellCheck={false} maxLength={200} />
        </FormField>
        <FormField label="Client secret" name="clientSecret" required hint={hints.clientSecret} state={state}>
          <Input type="password" autoComplete="off" spellCheck={false} maxLength={200} />
        </FormField>
      </div>
      <SubmitButton pendingLabel="Saving…">{saved ? "Replace the app" : "Save the app"}</SubmitButton>
    </form>
  );
}
