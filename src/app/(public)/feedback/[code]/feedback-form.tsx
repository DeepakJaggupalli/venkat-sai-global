"use client";

import { CheckCircle2 } from "lucide-react";
import { useActionState } from "react";

import { FormErrorAlert } from "@/components/shared/form";

import { answerFeedbackAction } from "./actions";

const SCALE = [
  { value: 1, label: "Poor" },
  { value: 2, label: "Fair" },
  { value: 3, label: "Good" },
  { value: 4, label: "Very good" },
  { value: 5, label: "Excellent" },
];

function Rating({ name, legend }: { name: string; legend: string }) {
  return (
    <fieldset className="rounded-3xl border border-border bg-white p-5">
      <legend className="px-1 font-semibold text-foreground">{legend}</legend>
      <div className="mt-3 grid grid-cols-5 gap-2">
        {SCALE.map((s) => (
          <label key={s.value} className="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl border border-border text-sm has-checked:border-teal has-checked:bg-teal-soft">
            <input type="radio" name={name} value={s.value} required className="sr-only" />
            <span className="text-lg font-bold">{s.value}</span>
            <span className="text-xs text-muted-foreground">{s.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Two ratings, would-hire-again, a comment and who answered. */
export function FeedbackForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(answerFeedbackAction, null);
  if (state?.ok) {
    return (
      <p className="flex items-center gap-2 rounded-3xl bg-success-soft p-6 text-lg font-semibold text-success-strong" role="status" data-testid="feedback-thanks">
        <CheckCircle2 aria-hidden="true" className="size-6" />
        Thank you. Your feedback helps us send you the right people.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-5" data-testid="feedback-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="code" value={code} />
      <Rating name="workQuality" legend="Quality of work" />
      <Rating name="conduct" legend="Conduct and attendance" />
      <fieldset className="rounded-3xl border border-border bg-white p-5">
        <legend className="px-1 font-semibold text-foreground">Would you hire this worker again?</legend>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {["yes", "no"].map((v) => (
            <label key={v} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border text-base font-semibold has-checked:border-teal has-checked:bg-teal-soft">
              <input type="radio" name="wouldRehire" value={v} required className="size-4 accent-[var(--brand-teal)]" />
              {v === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-2 rounded-3xl border border-border bg-white p-5">
        <span className="font-semibold text-foreground">Comments (optional)</span>
        <textarea name="comments" rows={3} maxLength={1500} className="w-full rounded-xl border border-input px-3 py-2 text-base" />
      </label>
      <div className="grid gap-4 rounded-3xl border border-border bg-white p-5 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-foreground">Your name (optional)</span>
          <input name="respondentName" maxLength={120} className="h-11 w-full rounded-xl border border-input px-3 text-base" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-foreground">Your role (optional)</span>
          <input name="respondentRole" maxLength={120} placeholder="e.g. Site supervisor" className="h-11 w-full rounded-xl border border-input px-3 text-base" />
        </label>
      </div>
      <button type="submit" disabled={pending} className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] disabled:opacity-70 sm:w-auto" data-testid="feedback-submit">
        {pending ? "Sending…" : "Send feedback"}
      </button>
    </form>
  );
}
