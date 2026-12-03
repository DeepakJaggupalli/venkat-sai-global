import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { requireFeature } from "@/modules/settings/feature-gate";
import { getTestToTake } from "@/modules/online-tests/service";

import { requireOnboardedCandidate } from "../../../_lib/guard";
import { TestForm } from "./test-form";

export const metadata: Metadata = { title: "Online test" };

/** Take one online test (only while enrolled, not yet passed, and with tries left). */
export default async function TakeTestPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("training.online_tests");
  const { candidate } = await requireOnboardedCandidate();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const view = await getTestToTake(candidate.id, id);
  if (!view) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={view.test.title}
        eyebrow={view.courseTitle}
        description={`${view.questions.length} questions · pass mark ${view.test.passPercent}% · try ${view.item.attemptsUsed + 1} of ${view.test.maxAttempts}`}
        backLink={{ href: "/talent/training/tests", label: "My online tests" }}
      />
      {view.test.instructions ? <p className="rounded-xl bg-surface-subtle p-4 text-sm whitespace-pre-line">{view.test.instructions}</p> : null}
      {view.item.canTake ? (
        <TestForm testId={view.test.id} questions={view.questions} passPercent={view.test.passPercent} />
      ) : (
        <p className="rounded-xl border border-border bg-card p-5">{view.item.passed ? "You already passed this test." : "You have no tries left for this test. Please contact us."}</p>
      )}
    </div>
  );
}
