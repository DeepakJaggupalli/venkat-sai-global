import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { ActionForm } from "@/components/admin/action-form";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff } from "@/modules/identity/authz";
import { listTests, venkatSaiCourseOptions } from "@/modules/online-tests/service";

import { TrainingTabs } from "../_components/training-tabs";
import { createTestAction } from "./actions";

export const metadata: Metadata = { title: "Online tests · Training" };

const STATUS = { draft: { label: "Hidden (draft)", tone: "neutral" }, published: { label: "Live for learners", tone: "success" }, archived: { label: "Archived", tone: "neutral" } } as const;

/** Online multiple-choice tests for Venkat Sai courses: passing completes the course and makes the certificate for approval. */
export default async function OnlineTestsPage() {
  const ctx = await requireStaff("training.manage");
  const [tests, courseOptions] = await Promise.all([listTests(ctx), venkatSaiCourseOptions(ctx)]);

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="training.online_tests" />
      <PageHeader
        title="Online tests"
        description="Multiple-choice tests for your courses. Learners enrolled in a batch take the test in their account; it is marked automatically. A pass completes their course, and the course certificate waits for your approval."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Training", href: "/admin/training" }, { label: "Online tests" }]}
      />
      <TrainingTabs />
      {tests.length ? (
        <ul className="grid gap-4 lg:grid-cols-2" data-testid="test-list">
          {tests.map((t) => (
            <li key={t.id}>
              <Link href={`/admin/training/tests/${t.id}`} className="block h-full rounded-xl border border-border bg-card p-5 transition-colors hover:border-teal/50">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-heading text-base font-semibold text-navy">{t.title}</h2>
                  <StatusBadge size="sm" tone={STATUS[t.status].tone}>
                    {STATUS[t.status].label}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{t.courseTitle}</p>
                <p className="mt-3 text-sm">
                  {t.questions} questions · pass mark {t.passPercent}% · {t.attempts} attempts · {t.passes} passed
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<ListChecks />} title="No online tests yet" description="Create one below for any of your courses." />
      )}
      <SectionCard title="New online test">
        {courseOptions.length ? (
          <ActionForm
            action={createTestAction}
            submitLabel="Create test"
            columns={2}
            successHref="/admin/training/tests/{id}"
            testId="create-test-form"
            fields={[
              { name: "courseId", label: "Course", kind: "select", options: courseOptions },
              { name: "title", label: "Test name", placeholder: "e.g. Final test" },
              { name: "passPercent", label: "Pass mark (%)", kind: "number", min: 1, max: 100, defaultValue: 60 },
              { name: "maxAttempts", label: "Tries allowed", kind: "number", min: 1, max: 20, defaultValue: 3 },
              { name: "completesCourse", label: "Passing completes the course (makes the certificate)", kind: "checkbox", defaultValue: true, wide: true },
              { name: "instructions", label: "Instructions for learners", kind: "textarea", optional: true, rows: 2, wide: true },
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Create a Venkat Sai course first (Training, Courses).</p>
        )}
      </SectionCard>
    </div>
  );
}
