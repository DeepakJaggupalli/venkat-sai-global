"use client";

import { Lock, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
import { toast } from "sonner";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Button } from "@/components/ui/button";
import { CHANNEL_LABELS } from "@/modules/notifications/catalog";
import { resetEventRuleAction, saveEventRuleAction } from "@/modules/notifications/rules-actions";
import type { EventRuleView, RuleChannel, RuleChoice } from "@/modules/notifications/rules-service";

const LABELS: Record<RuleChannel, string> = { ...CHANNEL_LABELS, push: "Phone push (staff)" };

type Props = {
  rule: EventRuleView;
  roleOptions: { value: string; label: string }[];
  /** notifications.quiet_hours is on (else the current choice is kept in a hidden field). */
  showQuiet: boolean;
  /** notifications.staff_push is on and the event is one staff can pick. */
  showPush: boolean;
};

function defaultText(rule: EventRuleView, channel: RuleChannel): string {
  if (channel === "push") return "Standard (staff who picked it)";
  return rule.defaultChannels.includes(channel) ? "Standard (on)" : "Standard (off)";
}

function ChannelChoice({ rule, channel }: { rule: EventRuleView; channel: RuleChannel }) {
  const name = `channel_${channel}`;
  const current = rule.choices[channel];
  const options: { value: RuleChoice; label: string; disabled?: boolean }[] = [
    { value: "default", label: defaultText(rule, channel) },
    { value: "on", label: "On" },
    { value: "off", label: "Off", disabled: rule.mandatory },
  ];
  return (
    <fieldset className="min-w-0 rounded-lg border border-border p-3" data-testid={`rule-${rule.eventKey}-${channel}`}>
      <legend className="px-1 text-sm font-medium text-foreground">{LABELS[channel]}</legend>
      <div className="flex flex-col gap-2">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-6 items-center gap-2 text-sm text-foreground has-disabled:text-muted-foreground">
            <input type="radio" name={name} value={o.value} defaultChecked={current === o.value} disabled={o.disabled} className="size-4 accent-teal" />
            {o.label}
          </label>
        ))}
      </div>
      {rule.mandatory ? (
        <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          <Lock className="size-3" aria-hidden="true" />
          Required message: cannot be switched off.
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * One event's rule: each channel Standard / On / Off (three-state radio groups), staff roles for staff alerts and
 * "Wait for quiet hours". Rules only narrow: a person's own opt-out and the website-wide channel switches still win.
 */
export function EventRuleForm({ rule, roleOptions, showQuiet, showPush }: Props) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveEventRuleAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });
  const [resetting, startReset] = useTransition();
  const channels: RuleChannel[] = ["in_app", "email", "sms", "whatsapp", ...(showPush && rule.pushEvent ? (["push"] as const) : [])];
  const roleErrors = state?.ok === false ? state.fieldErrors?.staffRoleKeys : undefined;

  const reset = () =>
    startReset(async () => {
      const result = await resetEventRuleAction({ eventKey: rule.eventKey });
      if (result.ok) {
        toast.success(result.message ?? "Back to the standard settings");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });

  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid={`rule-form-${rule.eventKey}`}>
      <input type="hidden" name="eventKey" value={rule.eventKey} />
      <FormErrorAlert state={state} />
      {rule.pushEvent && !showPush ? <input type="hidden" name="channel_push" value={rule.choices.push} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {channels.map((channel) => (
          <ChannelChoice key={channel} rule={rule} channel={channel} />
        ))}
      </div>

      {rule.staffEvent && roleOptions.length ? (
        <fieldset className="rounded-lg border border-border p-3" aria-describedby={`${rule.eventKey}-roles-hint`}>
          <legend className="px-1 text-sm font-medium text-foreground">Staff roles that get this alert</legend>
          <p id={`${rule.eventKey}-roles-hint`} className="mb-2 text-xs text-muted-foreground">
            None ticked = everyone whose role allows it. Super admins always get it. Applies when the message goes to the team, not to one named person.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {roleOptions.map((role) => (
              <label key={role.value} className="flex min-h-6 items-center gap-2 text-sm text-foreground">
                <input type="checkbox" name="staffRoleKeys[]" value={role.value} defaultChecked={rule.staffRoleKeys.includes(role.value)} className="size-4 accent-teal" />
                {role.label}
              </label>
            ))}
          </div>
          {roleErrors?.length ? (
            <p role="alert" className="mt-2 text-sm text-danger-strong">
              {roleErrors[0]}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {showQuiet ? (
        <label className="flex items-start gap-2 text-sm text-foreground has-disabled:text-muted-foreground">
          <input
            type="checkbox"
            name="respectQuietHours"
            defaultChecked={rule.mandatory || rule.respectQuietHours}
            disabled={rule.mandatory}
            className="mt-0.5 size-4 accent-teal"
          />
          <span>
            Wait for quiet hours
            <span className="block text-xs text-muted-foreground">
              {rule.mandatory
                ? "Urgent or required message: always sent at once."
                : "SMS, WhatsApp and phone push sent in quiet hours go out when they end. In-app messages and emails are never held."}
            </span>
          </span>
        </label>
      ) : (
        <input type="hidden" name="respectQuietHours" value={rule.respectQuietHours ? "on" : ""} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton size="sm">Save rule</SubmitButton>
        {rule.saved ? (
          <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={resetting} data-testid={`rule-reset-${rule.eventKey}`}>
            <RotateCcw aria-hidden="true" />
            {resetting ? "Resetting..." : "Use the standard settings"}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
