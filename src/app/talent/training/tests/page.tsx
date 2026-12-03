import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireFeature } from "@/modules/settings/feature-gate";
import { StatusBadge } from "@/components/shared/status-badge";
import { listTestsForCandidate } from "@/modules/online-tests/service";

import { requireOnboardedCandidate } from "../../_lib/guard";

export const metadata: Metadata = { title: "My online tests" };

/** Online tests for the courses the person is enrolled in. */
export default async function MyTestsPage() {
  await requireFeature("training.online_tests");
  const { candidate } = await requireOnboardedCandidate();
  const tests = await listTestsForCandidate(candidate.id);
  return (
    <div className="space-y-6">
      <PageHeader title="My online tests" description="Tests for the courses you joined. Pass the test to complete the course and get your certificate." />
      {tests.length ? (
        <ul className="grid gap-4 xl:grid-cols-2" data-testid="my-tests">
          {tests.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-heading text-base font-semibold text-navy">{t.title}</h2>
                  <p className="text-sm text-muted-foreground">{t.courseTitle}</p>
                </div>
                {t.passed ? (
                  <StatusBadge size="sm" tone="success">
                    Passed
                  </StatusBadge>
                ) : null}
              </div>
              <p className="text-sm">
                {t.questions} questions · pass mark {t.passPercent}% · tries used {t.attemptsUsed} of {t.maxAttempts}
                {t.bestScore !== null ? ` · best ${t.bestScore}%` : ""}
              </p>
              {t.canTake ? (
                <Link href={`/talent/training/tests/${t.id}`} className="inline-flex w-fit min-h-11 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-white hover:bg-[#26262b]" data-testid="take-test">
                  {t.attemptsUsed ? "Try again" : "Start the test"}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<ListChecks />} title="No online tests for you yet" description="When a course you joined has an online test, it appears here." primaryAction={{ label: "Find courses", href: "/talent/training/courses" }} />
      )}
    </div>
  );
}
