import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getPublicFeedback } from "@/modules/employer-feedback/service";
import { requireFeature } from "@/modules/settings/feature-gate";

import { FeedbackForm } from "./feedback-form";

export const metadata: Metadata = { title: "Feedback on a worker", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The employer's private feedback link (sent by Venkat Sai some months after the worker joined). */
export default async function EmployerFeedbackPage({ params }: { params: Promise<{ code: string }> }) {
  await requireFeature("ops.employer_feedback");
  const f = await getPublicFeedback((await params).code.toUpperCase());
  if (!f) notFound();
  return (
    <div className="container-page max-w-xl space-y-6 py-10 sm:py-14">
      <header className="space-y-2">
        <p className="label-dot">Venkat Sai Global</p>
        <h1 className="font-display text-3xl text-foreground">How is {f.workerName} doing?</h1>
        <p className="text-muted-foreground">
          {f.workerName} ({f.trade}) joined your team through us. Your honest rating takes one minute and helps us send you the right people.
          {f.answered ? " You already answered; sending again replaces your earlier answer." : ""}
        </p>
      </header>
      <FeedbackForm code={f.code} />
    </div>
  );
}
