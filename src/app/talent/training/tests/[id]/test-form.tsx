"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { FormErrorAlert } from "@/components/shared/form";

import { submitTestAction } from "./actions";

type Q = { id: string; question: string; options: string[] };

/** The test itself: every question with its options as radio buttons; the result replaces the form. */
export function TestForm({ testId, questions, passPercent }: { testId: string; questions: Q[]; passPercent: number }) {
  const [state, action, pending] = useActionState(submitTestAction, null);
  if (state?.ok && state.data) {
    const r = state.data;
    return (
      <div className="space-y-4 rounded-2xl border border-border bg-card p-6" role="status" data-testid="test-result">
        <p className={`flex items-center gap-2 text-xl font-semibold ${r.passed ? "text-success-strong" : "text-danger-strong"}`}>
          {r.passed ? <CheckCircle2 aria-hidden="true" className="size-7" /> : <XCircle aria-hidden="true" className="size-7" />}
          {r.passed ? "You passed" : "Not passed this time"}
        </p>
        <p>
          {r.correct} of {r.total} correct ({r.scorePercent}%). Pass mark: {passPercent}%.
        </p>
        {r.courseCompleted ? <p className="rounded-xl bg-success-soft p-3 text-sm">Your course is complete. Your certificate is being prepared and will appear under Certificates when it is approved.</p> : null}
        {!r.passed ? <p className="text-sm text-muted-foreground">{r.attemptsLeft ? `You can try ${r.attemptsLeft} more time${r.attemptsLeft === 1 ? "" : "s"}.` : "No tries left. Please contact us."}</p> : null}
        <Link href="/talent/training/tests" className="inline-flex text-sm font-semibold text-teal-strong underline-offset-4 hover:underline">
          Back to my tests
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5" data-testid="test-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="testId" value={testId} />
      <ol className="space-y-4">
        {questions.map((q, n) => (
          <li key={q.id} className="rounded-2xl border border-border bg-card p-5">
            <fieldset>
              <legend className="font-medium text-foreground">
                {n + 1}. {q.question}
              </legend>
              <div className="mt-3 space-y-2">
                {q.options.map((o, i) => (
                  <label key={i} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-checked:border-teal has-checked:bg-teal-soft">
                    <input type="radio" name={`q_${q.id}`} value={i} required className="mt-1 size-4 accent-[var(--brand-teal)]" />
                    <span>{o}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <button type="submit" disabled={pending} className="inline-flex min-h-12 items-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] disabled:opacity-70" data-testid="test-submit">
        {pending ? "Marking…" : "Submit answers"}
      </button>
    </form>
  );
}
