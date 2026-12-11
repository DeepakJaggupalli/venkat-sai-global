"use client";

import { useRecruiterForm } from "@/components/recruiter/use-form-action";
import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { acceptPartnerConductAction } from "@/modules/partner-trust/actions";

/**
 * Electronic acceptance of the code of conduct: typed full name + confirmation, for the member themselves. The service
 * records the version, a hash of the text, the time, a hashed network address and the browser. `next` returns the
 * member to the page they came from (a submit page).
 */
export function AcceptConductForm({ version, defaultName, next }: { version: string; defaultName: string; next: string | null }) {
  const { state, pending, onSubmit } = useRecruiterForm(acceptPartnerConductAction);
  useActionToast(state);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border border-border bg-surface-subtle p-4" data-testid="accept-conduct-form">
      <input type="hidden" name="version" value={version} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <FormErrorAlert state={state} fieldLabels={{ acceptedByName: "Your full name", confirm: "Confirmation", version: "Version" }} />
      <FormField label="Your full name" name="acceptedByName" required state={state} hint="Typing your name is your electronic signature. You accept for yourself, not for your whole agency.">
        <Input defaultValue={defaultName} autoComplete="name" maxLength={120} />
      </FormField>
      <FormField label="I accept the code of conduct" name="confirm" required state={state} hideLabel>
        {(field) => (
          <div className="flex items-start gap-3">
            <input {...field} type="checkbox" value="true" className="mt-1 size-4 shrink-0 accent-[var(--color-navy)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" />
            <label htmlFor={field.id} className="text-sm leading-6 text-foreground">
              I have read version {version} of the code of conduct and I will follow it whenever I deal with candidates for Venkat Sai Global.
            </label>
          </div>
        )}
      </FormField>
      <div className="flex justify-end">
        <SubmitButton pending={pending} pendingLabel="Recording acceptance…">
          Accept the code of conduct
        </SubmitButton>
      </div>
    </form>
  );
}
