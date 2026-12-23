"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/actions";
import { connectSocialAccountAction } from "@/modules/social/actions";
import type { SocialKeyAccount } from "@/modules/social/rules";

type Field = { name: string; label: string; hint: string; placeholder?: string; maxLength: number };

/**
 * What each account needs. Values are typed fresh every time: saved values never come back to the browser.
 * Google Business Profile and LinkedIn connect by logging in instead (oauth-connect-panel.tsx).
 */
const FIELDS: Record<SocialKeyAccount, Field[]> = {
  facebook: [
    { name: "pageId", label: "Facebook Page ID", hint: "A number. Meta Business Suite, Settings, Page details, or the Page's About, Page transparency.", maxLength: 30 },
    { name: "pageToken", label: "Long-lived Page access token", hint: "From your Meta app (Graph API Explorer or Business settings, System users). It never expires when made for a system user.", maxLength: 1000 },
  ],
  instagram: [
    {
      name: "igUserId",
      label: "Instagram professional account ID",
      hint: "A number, not the @username. Graph API Explorer: <page-id>?fields=instagram_business_account. Posts use the Facebook Page token.",
      maxLength: 30,
    },
  ],
  telegram: [
    { name: "botToken", label: "Bot token", hint: "From @BotFather in Telegram (/newbot). Add the bot to the channel as an admin that may post messages.", maxLength: 80 },
    { name: "channel", label: "Channel", hint: "The public @name of the channel, or the number starting with -100 for a private channel.", placeholder: "@channelname", maxLength: 40 },
  ],
  google: [
    {
      name: "serviceAccountJson",
      label: "Service account key (JSON)",
      hint: "Open the downloaded key file, copy everything and paste it here. Only the email, private key and token address are kept, encrypted.",
      maxLength: 10_000,
    },
  ],
};

export function SocialConnectForm({ account, saved }: { account: SocialKeyAccount; saved: boolean }) {
  const router = useRouter();
  const [state, formAction] = useActionState<ActionState<undefined>, FormData>(connectSocialAccountAction, null);
  useActionToast(state, { onSuccess: () => router.refresh(), onError: () => router.refresh() });
  const fields = FIELDS[account];

  return (
    <form action={formAction} noValidate className="space-y-4" autoComplete="off">
      <input type="hidden" name="account" value={account} />
      <FormErrorAlert state={state} />
      {saved ? <p className="text-sm text-muted-foreground">Values are saved. Enter all of them again to replace them.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <FormField key={field.name} label={field.label} name={field.name} required hint={field.hint} state={state} className={fields.length === 1 ? "sm:col-span-2" : undefined}>
            <Input type="password" autoComplete="off" spellCheck={false} maxLength={field.maxLength} placeholder={field.placeholder} />
          </FormField>
        ))}
      </div>
      <SubmitButton pendingLabel="Saving and testing…">{saved ? "Replace and test" : "Save and test"}</SubmitButton>
    </form>
  );
}
