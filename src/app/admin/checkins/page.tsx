import { HeartHandshake, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { ContractBadge } from "@/components/admin/contract-checks/contract-badge";
import { ContractChecksTab } from "@/components/admin/contract-checks/contract-checks-tab";
import { SalaryChecksTab } from "@/components/admin/salary-checks/salary-checks-tab";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { CheckinStatus } from "@/db/schema/worker-checkins";
import { sp, type SearchParams } from "@/lib/http";
import { CARE_KIND_LABELS, CHECKIN_KIND_FILTERS, parseKindFilter, type CheckinKindFilter } from "@/modules/checkins/labels";
import { checkinDaysText, checkinSchedule, countCheckins, ensureCheckinsQuietly, listCheckins, type CheckinListItem } from "@/modules/checkins/service";
import { contractChecksOn, contractSummariesForCvs } from "@/modules/contract-checks/service";
import { requireStaff } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { handleCheckinAction } from "./actions";

export const metadata: Metadata = { title: "Worker check-ins" };

const TABS: { key: string; label: string; statuses: CheckinStatus[] }[] = [
  { key: "help", label: "Needs help", statuses: ["needs_help"] },
  { key: "due", label: "To send", statuses: ["due"] },
  { key: "sent", label: "Sent, no answer yet", statuses: ["sent"] },
  { key: "ok", label: "All fine", statuses: ["answered"] },
  { key: "handled", label: "Handled", statuses: ["handled"] },
];

function Answer({ label, value }: { label: string; value: boolean | null }) {
  if (value === null) return null;
  return (
    <span className={value ? "text-success-strong" : "font-semibold text-danger-strong"}>
      {label}: {value ? "Yes" : "No"}
    </span>
  );
}

function pageHref(tab: string, kind: CheckinKindFilter): string {
  return `/admin/checkins?tab=${tab}${kind === "all" ? "" : `&kind=${kind}`}`;
}

/**
 * Safety check-ins on the days set in Settings (7 and 30 by default) after a worker travels (CV status "Departed"). Send each link on WhatsApp with one
 * click; anyone who says "no" or writes a message appears under "Needs help" until you mark it handled. With care
 * after flying on: the arrival and month 1, 3 and 6 check-ins, a Kind filter, the accommodation answer and whether the
 * worker was told in the People Portal. Staff only: answers are never shown to employers.
 */
export default async function CheckinsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("ops.worker_checkins");
  await ensureCheckinsQuietly();
  const params = await searchParams;
  const careOn = await featureOn("care.after_flying");
  const kind = careOn ? parseKindFilter(sp(params, "kind")) : "all";
  const [counts, schedule, askContract] = await Promise.all([countCheckins(kind), checkinSchedule(), contractChecksOn()]);
  const when = checkinDaysText(schedule.map((slot) => slot.day));
  const careWhen = schedule.map((slot) => (slot.kind ? `${CARE_KIND_LABELS[slot.kind]} (day ${slot.day})` : `day ${slot.day}`)).join(", ");
  const fallback = counts.needs_help ? "help" : "due";
  const tab = TABS.find((t) => t.key === sp(params, "tab")) ?? TABS.find((t) => t.key === fallback)!;
  const items = await listCheckins(ctx, tab.statuses, kind);
  const contracts = await contractSummariesForCvs(ctx, items.map((c) => c.cvSubmissionId));
  const n = (t: (typeof TABS)[number]) => t.statuses.reduce((a, s) => a + counts[s], 0);

  const row = (c: CheckinListItem) => (
    <li key={c.id} className="space-y-3 p-4" data-testid="checkin-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-navy">
            {c.name} · {c.trade}
          </p>
          <p className="text-sm text-muted-foreground">
            {[c.country, c.employer, c.phone].filter(Boolean).join(" · ")} · travelled {c.departedAt ? <DateText value={c.departedAt} dateOnly /> : "-"} ·{" "}
            <Link href={`/admin/cv-submissions/${c.cvSubmissionId}`} className="underline underline-offset-4">
              {c.cvCode}
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ContractBadge summary={contracts.get(c.cvSubmissionId)} />
          <StatusBadge size="sm" tone={c.status === "needs_help" ? "danger" : c.status === "answered" ? "success" : "info"}>
            {c.kind ? `${CARE_KIND_LABELS[c.kind]} · day ${c.dayMark}` : `Day ${c.dayMark}`}
          </StatusBadge>
        </div>
      </div>
      {c.answeredAt ? (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Answer label="Reached safely" value={c.reachedSafely} />
          <Answer label="Accommodation OK" value={c.accommodationOk} />
          <Answer label="Paid on time" value={c.paidOnTime} />
          <Answer label="Work, food and stay as promised" value={c.treatedWell} />
        </p>
      ) : null}
      {c.notifiedAt ? (
        <p className="text-sm text-muted-foreground">
          Told in the portal: <DateText value={c.notifiedAt} mode="datetime" />
        </p>
      ) : null}
      {c.message ? <p className="rounded-lg bg-danger-soft p-3 text-sm whitespace-pre-line">“{c.message}”</p> : null}
      {c.staffNote ? <p className="text-sm text-muted-foreground">Handled: {c.staffNote}</p> : null}
      <div className="flex flex-wrap items-start gap-3">
        {c.status === "due" || c.status === "sent" ? (
          <Button asChild size="sm" variant={c.status === "due" ? "default" : "outline"}>
            <a href={`/admin/checkins/${c.id}/whatsapp`} target="_blank" rel="noopener noreferrer" data-testid="send-checkin">
              <MessageCircle aria-hidden="true" />
              {c.status === "due" ? "Send on WhatsApp" : "Send again"}
            </a>
          </Button>
        ) : null}
        {c.status === "needs_help" ? (
          <>
            <Button asChild size="sm">
              <a href={`https://wa.me/${c.phone.replace(/[^\d]/g, "")}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" />
                WhatsApp {c.name.split(" ")[0]}
              </a>
            </Button>
            <div className="w-full max-w-md">
              <ActionForm action={handleCheckinAction} hidden={{ id: c.id }} submitLabel="Mark handled" submitVariant="outline" fields={[{ name: "note", label: "What you did", kind: "textarea", rows: 2, placeholder: "e.g. Spoke to the employer, salary paid on 12th" }]} />
            </div>
          </>
        ) : null}
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worker check-ins"
        description={
          careOn
            ? `Care after flying: after a worker travels (CV status Departed), check-ins are made on these days: ${careWhen || "none (switch the kinds on in Settings, Modules)"}. Workers with a People Portal account linked by verified phone are told there; send the others the link on WhatsApp with one click. Arrival asks whether they reached safely and their accommodation is OK; month check-ins also ask about the salary and how they are treated${askContract ? ", and, until they have answered it, whether the job and pay are the same as the contract" : ""}. Anyone who needs help shows here and on your home screen until you handle it. Answers are for our team only, never for employers. Change the days in Settings, Care after flying.`
            : `${when} after a worker travels (CV status Departed), a short check-in is ready: send it on WhatsApp with one click. The worker answers 3 questions${askContract ? " and, until they have answered it, whether the job and pay are the same as the contract" : ""}. Anyone who needs help shows here and on your home screen until you handle it. Change the days in Settings, Recruitment.`
        }
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Worker check-ins" }]}
      />
      <nav aria-label="Check-in status" className="-mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-2">
          {TABS.map((t) => (
            <li key={t.key}>
              <a
                href={pageHref(t.key, kind)}
                aria-current={tab.key === t.key ? "page" : undefined}
                className="flex min-w-32 flex-col rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40 aria-[current=page]:border-teal aria-[current=page]:bg-teal-soft"
              >
                <span className="text-xs font-medium text-muted-foreground">{t.label}</span>
                <span className="font-heading text-xl font-semibold text-foreground">{n(t)}</span>
              </a>
            </li>
          ))}
          <ContractChecksTab ctx={ctx} />
          <SalaryChecksTab ctx={ctx} />
        </ol>
      </nav>
      {careOn ? (
        <nav aria-label="Check-in kind" className="flex flex-wrap gap-2" data-testid="checkin-kind-filter">
          {CHECKIN_KIND_FILTERS.map((f) => (
            <a
              key={f.key}
              href={pageHref(tab.key, f.key)}
              aria-current={kind === f.key ? "page" : undefined}
              className="rounded-full border border-border bg-card px-3 py-1 text-sm font-medium text-foreground transition-colors hover:border-teal/40 aria-[current=page]:border-teal aria-[current=page]:bg-teal-soft"
            >
              {f.label}
            </a>
          ))}
        </nav>
      ) : null}
      {items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="checkin-list">
          {items.map(row)}
        </ul>
      ) : (
        <EmptyState icon={<HeartHandshake />} title="Nothing here" description={`Check-ins appear ${when} after you set a CV to Departed.`} />
      )}
    </div>
  );
}
