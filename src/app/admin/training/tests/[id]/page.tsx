import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff } from "@/modules/identity/authz";
import { getTestForStaff } from "@/modules/online-tests/service";

import { TrainingTabs } from "../../_components/training-tabs";
import { addQuestionsAction, deleteQuestionAction, setTestStatusAction, updateTestAction } from "../actions";

export const metadata: Metadata = { title: "Online test · Training" };

const EXAMPLE = `1. What does SMAW stand for?
a) Shielded metal arc welding *
b) Submerged metal arc welding
c) Stud metal arc welding

2. Which position is pipe welding with the pipe fixed at 45 degrees?
a) 2G
b) 5G
c) 6G *`;

/** One online test: publish or hide, settings, paste questions, the questions with their right answers, and attempts. */
export default async function OnlineTestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff("training.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getTestForStaff(ctx, id);
  if (!data) notFound();
  const { test, courseTitle, questions, attempts } = data;
  const live = test.status === "published";

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="training.online_tests" />
      <PageHeader
        title={test.title}
        eyebrow={courseTitle}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Training", href: "/admin/training" }, { label: "Online tests", href: "/admin/training/tests" }, { label: test.title }]}
        status={<StatusBadge tone={live ? "success" : "neutral"}>{live ? "Live for learners" : test.status === "archived" ? "Archived" : "Hidden (draft)"}</StatusBadge>}
        actions={
          live ? (
            <ActionButton action={setTestStatusAction.bind(null, { testId: test.id, status: "draft" })}>Hide from learners</ActionButton>
          ) : (
            <ActionButton action={setTestStatusAction.bind(null, { testId: test.id, status: "published" })} variant="default" size="default" testId="publish-test">
              Publish
            </ActionButton>
          )
        }
      />
      <TrainingTabs />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <SectionCard title={`Questions (${questions.length})`} description="The right answer is marked with a tick. Learners never see it.">
          {questions.length ? (
            <ol className="space-y-4" data-testid="question-list">
              {questions.map((q, n) => (
                <li key={q.id} className="rounded-xl border border-border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium">
                      {n + 1}. {q.question}
                    </p>
                    <ActionButton action={deleteQuestionAction.bind(null, { questionId: q.id, testId: test.id })} confirm={{ title: "Delete this question?", destructive: true, confirmLabel: "Delete" }}>
                      Delete
                    </ActionButton>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm">
                    {q.options.map((o, i) => (
                      <li key={i} className={i === q.correctIndex ? "font-semibold text-success-strong" : "text-muted-foreground"}>
                        {String.fromCharCode(97 + i)}) {o} {i === q.correctIndex ? "✓" : ""}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">No questions yet. Paste them on the right.</p>
          )}
        </SectionCard>
        <div className="space-y-6">
          <SectionCard title="Add questions" description="Paste one question, then its options; put * after the right option. Leave an empty line between questions.">
            <ActionForm action={addQuestionsAction} hidden={{ testId: test.id }} submitLabel="Add questions" resetOnSuccess testId="add-questions-form" fields={[{ name: "questions", label: "Questions", kind: "textarea", rows: 12, placeholder: EXAMPLE }]} />
          </SectionCard>
          <SectionCard title="Settings">
            <ActionForm
              action={updateTestAction}
              hidden={{ testId: test.id }}
              submitLabel="Save settings"
              fields={[
                { name: "title", label: "Test name", defaultValue: test.title },
                { name: "passPercent", label: "Pass mark (%)", kind: "number", min: 1, max: 100, defaultValue: test.passPercent },
                { name: "maxAttempts", label: "Tries allowed", kind: "number", min: 1, max: 20, defaultValue: test.maxAttempts },
                { name: "completesCourse", label: "Passing completes the course (makes the certificate)", kind: "checkbox", defaultValue: test.completesCourse },
                { name: "instructions", label: "Instructions for learners", kind: "textarea", optional: true, rows: 2, defaultValue: test.instructions ?? "" },
              ]}
            />
          </SectionCard>
        </div>
      </div>

      <SectionCard title={`Attempts (${attempts.length})`}>
        {attempts.length ? (
          <ul className="divide-y divide-border text-sm" data-testid="attempt-list">
            {attempts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{a.name}</span> · try {a.attemptNumber} · {a.correct}/{a.total} ({Number(a.scorePercent)}%)
                </span>
                <span className="flex items-center gap-2">
                  <StatusBadge size="sm" tone={a.passed ? "success" : "danger"}>
                    {a.passed ? "Passed" : "Not passed"}
                  </StatusBadge>
                  <DateText value={a.submittedAt} mode="datetime" />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nobody has taken this test yet.</p>
        )}
      </SectionCard>
    </div>
  );
}
