"use client";

import { HeartHandshake } from "lucide-react";
import { useActionState } from "react";

import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { FormErrorAlert } from "@/components/shared/form";

import { answerCheckinAction } from "./actions";

const QUESTIONS = [
  { name: "reachedSafely", label: "Did you reach safely and start work?" },
  { name: "paidOnTime", label: "Are you getting your salary on time, as promised?" },
  { name: "treatedWell", label: "Are your work, food and stay as promised?" },
] as const;

/** Three yes / no questions and an optional message. */
export function CheckinForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(answerCheckinAction, null);
  if (state?.ok && state.data) {
    return state.data.needsHelp ? (
      <div className="space-y-3 rounded-3xl border border-border bg-white p-6" role="status" data-testid="checkin-help">
        <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <HeartHandshake aria-hidden="true" className="size-6 text-teal-strong" />
          Thank you for telling us. We will contact you soon.
        </p>
        <p className="text-sm text-muted-foreground">If it is urgent, message us now on WhatsApp. If you are in danger, contact the Indian Embassy in your country, or register a complaint on the Government of India MADAD portal (madad.gov.in).</p>
        <WhatsAppButton message="Hello Venkat Sai, I need help (from my check-in)." />
      </div>
    ) : (
      <p className="rounded-3xl bg-success-soft p-6 text-lg font-semibold text-success-strong" role="status" data-testid="checkin-ok">
        Thank you. We are happy everything is fine. Message us any time if you need help.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-5" data-testid="checkin-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="code" value={code} />
      {QUESTIONS.map((q) => (
        <fieldset key={q.name} className="rounded-3xl border border-border bg-white p-5">
          <legend className="px-1 font-semibold text-foreground">{q.label}</legend>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {["yes", "no"].map((v) => (
              <label key={v} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border text-base font-semibold has-checked:border-teal has-checked:bg-teal-soft">
                <input type="radio" name={q.name} value={v} required className="size-4 accent-[var(--brand-teal)]" />
                {v === "yes" ? "Yes" : "No"}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <label className="block space-y-2 rounded-3xl border border-border bg-white p-5">
        <span className="font-semibold text-foreground">Anything you want to tell us? (optional)</span>
        <textarea name="message" rows={3} maxLength={2000} className="w-full rounded-xl border border-input px-3 py-2 text-base" />
      </label>
      <button type="submit" disabled={pending} className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] disabled:opacity-70 sm:w-auto" data-testid="checkin-submit">
        {pending ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
