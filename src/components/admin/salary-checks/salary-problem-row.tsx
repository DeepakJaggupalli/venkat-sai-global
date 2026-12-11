import { MessageCircle, Phone } from "lucide-react";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { StaffContext } from "@/modules/identity/authz";
import { resolveSalaryCheckAction } from "@/modules/salary-checks/actions";
import type { SalaryCheckItem, SalaryMonthSummary } from "@/modules/salary-checks/queries";
import {
  isProblemMonth,
  monthLabel,
  problemStreak,
  SALARY_OUTCOME_LABELS,
  SALARY_OUTCOME_VALUES,
  SALARY_SOURCE_LABELS,
  SALARY_STATUS_LABELS,
  salaryBadge,
  shortMonthLabel,
  watchReasonFor,
} from "@/modules/salary-checks/rules";

import { SalaryWatchListLink } from "./watch-list-link";

const OUTCOME_OPTIONS = SALARY_OUTCOME_VALUES.map((value) => ({ value, label: SALARY_OUTCOME_LABELS[value] }));

/** Close an open salary problem with what staff found (queue rows and the CV page card). */
export function ResolveSalaryCheckForm({ id }: { id: string }) {
  return (
    <ActionForm
      action={resolveSalaryCheckAction}
      hidden={{ id }}
      submitLabel="Mark resolved"
      submitVariant="outline"
      testId="salary-resolve-form"
      fields={[
        { name: "outcome", label: "What you found", kind: "select", required: true, options: OUTCOME_OPTIONS },
        {
          name: "note",
          label: "What you did",
          kind: "textarea",
          rows: 2,
          hint: "Talk to the worker before you contact the employer.",
          placeholder: "e.g. Spoke to the worker and the employer; the salary was paid on 20 December",
        },
      ]}
    />
  );
}

/** The month, the answer (or waiting / no answer) and, for problems, whether staff closed it. */
export function SalaryMonthBadges({ item }: { item: Pick<SalaryCheckItem, "month" | "status" | "answer"> }) {
  const badge = salaryBadge(item);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium text-foreground">{monthLabel(item.month)}</span>
      <StatusBadge size="sm" tone={badge.tone}>
        {badge.label}
      </StatusBadge>
      {item.status === "open" || item.status === "resolved" ? (
        <StatusBadge size="sm" tone={item.status === "open" ? "warning" : "neutral"}>
          {SALARY_STATUS_LABELS[item.status]}
        </StatusBadge>
      ) : null}
    </span>
  );
}

/** Who answered and when, e.g. "Check-in link · 12 Dec 2026, 10:30". */
export function SalaryAnswerSource({ item }: { item: Pick<SalaryCheckItem, "source" | "answeredAt"> }) {
  if (!item.source || !item.answeredAt) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {SALARY_SOURCE_LABELS[item.source]} · <DateText value={item.answeredAt} mode="datetime" />
    </p>
  );
}

/** What staff recorded when they closed the item. */
export function SalaryResolution({ item }: { item: Pick<SalaryCheckItem, "outcome" | "staffNote" | "resolvedAt" | "resolvedByName"> }) {
  if (!item.outcome) return null;
  return (
    <div className="space-y-1 rounded-lg bg-surface-subtle p-3 text-sm" data-testid="salary-resolution">
      <p className="font-medium text-foreground">{SALARY_OUTCOME_LABELS[item.outcome]}</p>
      {item.staffNote ? <p className="whitespace-pre-line text-foreground">{item.staffNote}</p> : null}
      <p className="text-xs text-muted-foreground">
        {item.resolvedByName ?? "Staff"}
        {item.resolvedAt ? (
          <>
            , <DateText value={item.resolvedAt} mode="datetime" />
          </>
        ) : null}
      </p>
    </div>
  );
}

/** The last months of the same placement as one line of text (newest first). */
function HistoryLine({ history }: { history: readonly SalaryMonthSummary[] }) {
  if (history.length < 2) return null;
  return (
    <p className="text-xs text-muted-foreground" data-testid="salary-history">
      Last months: {history.map((h) => `${shortMonthLabel(h.month)}: ${salaryBadge(h).label}`).join(" · ")}
    </p>
  );
}

/**
 * One item in the Problems or Resolved tab. WhatsApp and Call need the full number (candidates.view_contact); the
 * worker's words are staff-only. The watch-list link suggests late pay or unpaid wages from the answer, and is not
 * offered once staff closed the item as "no real problem" (the same rule as the CV page card).
 */
export function SalaryProblemRow({ item, ctx, history, helpRequestId }: { item: SalaryCheckItem; ctx: StaffContext; history: readonly SalaryMonthSummary[]; helpRequestId: string | null }) {
  const firstName = item.name.trim().split(/\s+/)[0] ?? item.name;
  const { phone } = item;
  const streak = problemStreak(history, item.month);
  const reason = isProblemMonth(item) ? watchReasonFor(item.answer) : null;
  return (
    <li className="space-y-3 p-4" data-testid="salary-problem-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-navy">
            {item.name} · {item.trade}
          </p>
          <p className="text-sm text-muted-foreground">
            {[item.employer ?? "Employer not recorded", item.country, phone ?? `${item.phoneMasked} (needs the contact details permission)`].filter(Boolean).join(" · ")} ·{" "}
            <Link href={`/admin/cv-submissions/${item.cvSubmissionId}`} className="underline underline-offset-4">
              {item.cvCode}
            </Link>
          </p>
        </div>
        <SalaryMonthBadges item={item} />
      </div>
      {streak >= 2 ? <p className="text-sm font-medium text-danger-strong">{streak} months in a row with a salary problem</p> : null}
      <HistoryLine history={history} />
      {item.comment ? <p className="rounded-lg bg-danger-soft p-3 text-sm whitespace-pre-line">“{item.comment}”</p> : null}
      <SalaryAnswerSource item={item} />
      <div className="flex flex-wrap items-center gap-3">
        {phone ? (
          <>
            <Button asChild size="sm">
              <a href={`https://wa.me/${phone.replace(/[^\d]/g, "")}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" />
                WhatsApp {firstName}
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={`tel:${phone}`}>
                <Phone aria-hidden="true" />
                Call
              </a>
            </Button>
          </>
        ) : null}
        {helpRequestId ? (
          <Link href={`/admin/help-requests/${helpRequestId}`} className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" data-testid="salary-help-badge">
            <StatusBadge size="sm" tone="danger">
              Help request open
            </StatusBadge>
          </Link>
        ) : null}
        {reason ? <SalaryWatchListLink ctx={ctx} cvSubmissionId={item.cvSubmissionId} organizationId={item.organizationId} employer={item.employer} reason={reason} /> : null}
      </div>
      {item.status === "open" ? (
        <div className="max-w-md">
          <ResolveSalaryCheckForm id={item.id} />
        </div>
      ) : (
        <SalaryResolution item={item} />
      )}
    </li>
  );
}
