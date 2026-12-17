import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { DOCUMENTS_ADMIN_PATH, INTERNSHIPS_ADMIN_PATH, TASK_STATUS_LABELS } from "@/modules/documents/content";
import { getTaskWithSubmissions } from "@/modules/documents/service";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

import { deleteTaskAction, reviewSubmissionAction, updateTaskAction } from "../../../../actions";

export const metadata: Metadata = { title: "Task review" };

const TONE = { submitted: "warning", accepted: "success", redo: "danger" } as const;

/** One task: every intern's work, Accept or Redo (with comments); edit or delete the task. */
export default async function TaskPage({ params }: { params: Promise<{ id: string; taskId: string }> }) {
  const ctx = await requireStaff("training.certificates");
  await requireFeature("documents.enabled");
  const { id, taskId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) notFound();
  const data = await getTaskWithSubmissions(ctx, taskId);
  if (!data || data.programme.id !== id) notFound();
  const { task, programme, rows } = data;
  const backHref = `${INTERNSHIPS_ADMIN_PATH}/${programme.id}`;
  const waiting = rows.filter((r) => r.submission?.status === "submitted");
  const others = rows.filter((r) => r.submission?.status !== "submitted");

  const card = (r: (typeof rows)[number]) => (
    <li key={r.intern.id} className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="submission">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-navy">{r.intern.fullName}</p>
          {r.submission ? (
            <p className="text-xs text-muted-foreground">
              Sent <DateText value={r.submission.submittedAt} mode="datetime" />
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Nothing sent yet</p>
          )}
        </div>
        {r.submission ? (
          <StatusBadge size="sm" tone={TONE[r.submission.status]}>
            {TASK_STATUS_LABELS[r.submission.status]}
          </StatusBadge>
        ) : null}
      </div>
      {r.submission?.answer ? <p className="rounded-lg bg-surface-subtle p-3 text-sm whitespace-pre-line">{r.submission.answer}</p> : null}
      {r.submission?.link ? (
        <a href={r.submission.link} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-sm font-medium text-teal-strong underline underline-offset-4">
          {r.submission.link}
        </a>
      ) : null}
      {r.submission?.feedback ? <p className="text-sm text-muted-foreground">Your comment: {r.submission.feedback}</p> : null}
      {r.submission && r.submission.status !== "accepted" ? (
        <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-start">
          <ActionForm action={reviewSubmissionAction} hidden={{ submissionId: r.submission.id, taskId: task.id, programmeId: programme.id, decision: "accepted" }} submitLabel="Accept" testId="accept-submission" />
          <ActionForm
            action={reviewSubmissionAction}
            hidden={{ submissionId: r.submission.id, taskId: task.id, programmeId: programme.id, decision: "redo" }}
            submitLabel="Ask to redo"
            submitVariant="outline"
            fields={[{ name: "feedback", label: "What to change", kind: "textarea", rows: 2 }]}
          />
        </div>
      ) : null}
    </li>
  );

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="training.intern_tasks" />
      <PageHeader title={task.title} eyebrow={programme.title} breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Certificates and letters", href: DOCUMENTS_ADMIN_PATH }, { label: "Interns", href: INTERNSHIPS_ADMIN_PATH }, { label: programme.title, href: backHref }, { label: "Task" }]} />
      {waiting.length ? (
        <section className="space-y-3">
          <h2 className="font-heading text-lg font-semibold text-navy">Waiting for your review ({waiting.length})</h2>
          <ul className="grid gap-4 xl:grid-cols-2">{waiting.map(card)}</ul>
        </section>
      ) : null}
      <section className="space-y-3">
        <h2 className="font-heading text-lg font-semibold text-navy">Everyone else</h2>
        {others.length ? <ul className="grid gap-4 xl:grid-cols-2">{others.map(card)}</ul> : <p className="text-sm text-muted-foreground">No other interns.</p>}
      </section>
      <SectionCard title="Edit this task">
        <ActionForm
          action={updateTaskAction}
          hidden={{ taskId: task.id, programmeId: programme.id }}
          submitLabel="Save task"
          columns={2}
          fields={[
            { name: "title", label: "Task", defaultValue: task.title, wide: true },
            { name: "instructions", label: "Instructions", kind: "textarea", optional: true, rows: 4, wide: true, defaultValue: task.instructions ?? "" },
            { name: "dueOn", label: "Due date", kind: "date", optional: true, defaultValue: task.dueOn ?? "" },
          ]}
        />
        {rows.every((r) => !r.submission) ? (
          <div className="mt-4">
            <ActionButton action={deleteTaskAction.bind(null, { taskId: task.id, programmeId: programme.id })} confirm={{ title: "Delete this task?", destructive: true, confirmLabel: "Delete" }}>
              Delete task
            </ActionButton>
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}
