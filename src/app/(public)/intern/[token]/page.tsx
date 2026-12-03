import { CheckCircle2, Clock3, RotateCcw } from "lucide-react";
import type { Metadata } from "next";

import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { firstName, printDate, TASK_STATUS_LABELS, WORK_MODE_LABELS } from "@/modules/documents/content";
import { getInternWorkspace } from "@/modules/documents/service";

import { CARD } from "../../refer/_components/styles";
import { TaskForm } from "./task-form";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "My internship tasks", robots: { index: false, follow: false }, referrer: "no-referrer" };

const ICON = { submitted: Clock3, accepted: CheckCircle2, redo: RotateCcw } as const;
const TONE = { submitted: "bg-warning-soft text-warning-strong", accepted: "bg-success-soft text-success-strong", redo: "bg-danger-soft text-danger-strong" } as const;

/** An intern's private task page (link sent by Venkat Sai on WhatsApp; no account needed). */
export default async function InternTasksPage({ params }: { params: Promise<{ token: string }> }) {
  await requireFeature("training.intern_tasks");
  const { token } = await params;
  const ws = await getInternWorkspace(decodeURIComponent(token));

  if (!ws) {
    return (
      <div className="container-page max-w-2xl py-16">
        <div className={`${CARD} space-y-3 text-center`}>
          <h1 className="font-heading text-2xl font-semibold text-navy">This link does not work</h1>
          <p className="text-muted-foreground">It may be old or copied wrongly. Message us on WhatsApp and we will send you a new link.</p>
          <div className="flex justify-center">
            <WhatsAppButton message="Hello, my internship task page link does not work. Please send me a new one." />
          </div>
        </div>
      </div>
    );
  }

  const accepted = ws.tasks.filter((t) => t.submission?.status === "accepted").length;
  const total = ws.tasks.length;

  return (
    <div className="container-page max-w-3xl space-y-6 py-10 sm:py-14">
      <header className="space-y-3">
        <p className="label-dot">Internship tasks</p>
        <h1 className="font-display text-3xl text-foreground sm:text-4xl">Hello {firstName(ws.name)}</h1>
        <p className="text-muted-foreground">
          {ws.programme.title}
          {ws.programme.workMode ? ` · ${WORK_MODE_LABELS[ws.programme.workMode]}` : ""}
        </p>
        {ws.status === "completed" ? (
          <p className="rounded-2xl bg-success-soft p-4 font-medium text-success-strong">You finished the internship. Your certificate and letter of recommendation are being prepared.</p>
        ) : total ? (
          <div>
            <p className="text-sm font-medium">
              {accepted} of {total} tasks accepted
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-subtle" aria-hidden="true">
              <div className="h-full rounded-full bg-teal" style={{ width: `${Math.round((accepted / total) * 100)}%` }} />
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">No tasks yet. We will message you when the first one is ready.</p>
        )}
      </header>

      <ol className="space-y-4" data-testid="intern-tasks">
        {ws.tasks.map((t, n) => {
          const s = t.submission;
          const Icon = s ? ICON[s.status] : null;
          return (
            <li key={t.id} className={`${CARD} space-y-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Task {n + 1}</p>
                  <h2 className="font-heading text-lg font-semibold text-navy">{t.title}</h2>
                  {t.dueOn ? <p className="text-sm text-muted-foreground">Send by {printDate(t.dueOn)}</p> : null}
                </div>
                {s && Icon ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${TONE[s.status]}`}>
                    <Icon aria-hidden="true" className="size-4" />
                    {TASK_STATUS_LABELS[s.status]}
                  </span>
                ) : null}
              </div>
              {t.instructions ? <p className="whitespace-pre-line text-foreground/85">{t.instructions}</p> : null}
              {s?.feedback ? <p className="rounded-xl bg-surface-subtle p-3 text-sm">Comment from us: {s.feedback}</p> : null}
              {s?.status === "accepted" ? null : ws.status === "active" ? (
                <TaskForm token={decodeURIComponent(token)} taskId={t.id} answer={s?.answer ?? ""} link={s?.link ?? ""} resend={Boolean(s)} />
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-muted-foreground">
        Questions? <WhatsAppButton message={`Hello, I have a question about my internship tasks (${ws.programme.title}).`} label="Ask on WhatsApp" className="ms-1 align-middle" />
      </p>
    </div>
  );
}
