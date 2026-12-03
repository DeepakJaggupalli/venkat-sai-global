import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { CopyButton } from "@/components/shared/copy-button";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import type { EmployerFeedbackStatus } from "@/db/schema/employer-feedback";
import { sp, type SearchParams } from "@/lib/http";
import { countFeedback, ensureFeedbackQuietly, feedbackAfterDays, feedbackMessage, listFeedback, type FeedbackListItem } from "@/modules/employer-feedback/service";
import { requireStaff } from "@/modules/identity/authz";

import { markFeedbackSentAction } from "./actions";

export const metadata: Metadata = { title: "Employer feedback" };

const TABS: { key: EmployerFeedbackStatus; label: string }[] = [
  { key: "due", label: "To send" },
  { key: "sent", label: "Sent, no answer yet" },
  { key: "answered", label: "Answered" },
];

function Score({ label, value }: { label: string; value: number | null }) {
  if (value === null) return null;
  return (
    <span className={value <= 2 ? "font-semibold text-danger-strong" : "text-foreground"}>
      {label}: {value}/5
    </span>
  );
}

/**
 * Employer feedback on placed workers: requests made some days after travel (Settings, Recruitment), a message with the
 * private link to send to the employer, and the answers (a verified work history on each CV).
 */
export default async function EmployerFeedbackPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  await ensureFeedbackQuietly();
  const params = await searchParams;
  const [counts, days] = await Promise.all([countFeedback(), feedbackAfterDays()]);
  const tab = TABS.find((t) => t.key === sp(params, "tab")) ?? TABS[0]!;
  const items = await listFeedback(ctx, [tab.key]);

  const row = (f: FeedbackListItem) => (
    <li key={f.id} className="space-y-3 p-4" data-testid="feedback-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-navy">
            {f.name} · {f.trade}
          </p>
          <p className="text-sm text-muted-foreground">
            {[f.employer, f.country].filter(Boolean).join(" · ") || "Employer not recorded on the CV"} · travelled {f.departedAt ? <DateText value={f.departedAt} dateOnly /> : "-"} ·{" "}
            <Link href={`/admin/cv-submissions/${f.cvSubmissionId}`} className="underline underline-offset-4">
              {f.cvCode}
            </Link>
          </p>
        </div>
        {f.status === "answered" ? (
          <StatusBadge size="sm" tone={f.wouldRehire ? "success" : "warning"}>
            {f.wouldRehire ? "Would hire again" : "Would not hire again"}
          </StatusBadge>
        ) : null}
      </div>
      {f.status === "answered" ? (
        <div className="space-y-1 text-sm">
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <Score label="Quality of work" value={f.workQuality} />
            <Score label="Conduct and attendance" value={f.conduct} />
          </p>
          {f.comments ? <p className="rounded-lg bg-surface-subtle p-3 whitespace-pre-line">“{f.comments}”</p> : null}
          {f.respondentName || f.respondentRole ? <p className="text-muted-foreground">From {[f.respondentName, f.respondentRole].filter(Boolean).join(", ")}</p> : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <CopyButton value={feedbackMessage(f.name, f.trade, f.code)} label="message with the link" showLabel variant="outline" size="sm" />
          {f.status === "due" ? (
            <ActionButton action={markFeedbackSentAction.bind(null, { id: f.id })} testId="mark-feedback-sent">
              Mark as sent
            </ActionButton>
          ) : null}
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="ops.employer_feedback" />
      <PageHeader
        title="Employer feedback"
        description={`${days} days after a worker travels (CV status Departed), a feedback request is ready. Copy the message with the private link and send it to the employer on WhatsApp or email. The employer rates work and conduct and says whether they would hire the worker again. Change the days in Settings, Recruitment.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Employer feedback" }]}
      />
      <nav aria-label="Feedback status" className="-mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-2">
          {TABS.map((t) => (
            <li key={t.key}>
              <a
                href={`/admin/employer-feedback?tab=${t.key}`}
                aria-current={tab.key === t.key ? "page" : undefined}
                className="flex min-w-36 flex-col rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40 aria-[current=page]:border-teal aria-[current=page]:bg-teal-soft"
              >
                <span className="text-xs font-medium text-muted-foreground">{t.label}</span>
                <span className="font-heading text-xl font-semibold text-foreground">{counts[t.key]}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="feedback-list">
          {items.map(row)}
        </ul>
      ) : (
        <EmptyState icon={<Star />} title="Nothing here" description={`Feedback requests appear ${days} days after you set a CV to Departed.`} />
      )}
    </div>
  );
}
