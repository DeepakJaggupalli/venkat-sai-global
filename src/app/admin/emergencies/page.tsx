import { Ambulance, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { EMERGENCY_CASE_STATUSES, type EmergencyCaseStatus } from "@/db/schema/worker-welfare";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { EMERGENCY_KIND_LABELS, EMERGENCY_KIND_TONE, EMERGENCY_STATUS_LABELS } from "@/modules/worker-welfare/labels";
import { countEmergencyCases, emergencyStaleHours, listEmergencyCases, type EmergencyCaseListItem } from "@/modules/worker-welfare/queries";
import { EMERGENCIES_FEATURE, EMERGENCIES_PATH, EMERGENCY_PERMISSION, isStale } from "@/modules/worker-welfare/rules";
import { caseStatusParamSchema } from "@/modules/worker-welfare/schemas";

export const metadata: Metadata = { title: "Emergency cases" };

const EMPTY: Record<EmergencyCaseStatus, { title: string; description: string }> = {
  open: { title: "No open cases", description: "New cases appear here, opened by staff or from a help request." },
  in_progress: { title: "Nothing in progress", description: "Cases move here when someone starts working on them." },
  closed: { title: "No closed cases yet", description: "Closed cases stay here with their outcome and timeline." },
};

/**
 * Emergency cases of workers abroad (hospital, legal, missing, death and repatriation): open and in progress first by
 * the oldest update, with a warning when a case has had no update for the hours set in Settings.
 */
export default async function EmergenciesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await requireFeature(EMERGENCIES_FEATURE);
  const params = await searchParams;
  const [counts, staleHours] = await Promise.all([countEmergencyCases(ctx), emergencyStaleHours()]);
  const parsed = caseStatusParamSchema.safeParse(sp(params, "status"));
  const status: EmergencyCaseStatus = parsed.success ? parsed.data : counts.open > 0 ? "open" : "in_progress";
  const items = await listEmergencyCases(ctx, status);
  const now = new Date();

  const row = (c: EmergencyCaseListItem) => {
    const stale = isStale(c, now, staleHours);
    return (
      <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 p-4" data-testid="emergency-case-row">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <Link href={`${EMERGENCIES_PATH}/${c.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
              {c.code}
            </Link>
            <StatusBadge size="sm" tone={EMERGENCY_KIND_TONE[c.kind]}>
              {EMERGENCY_KIND_LABELS[c.kind]}
            </StatusBadge>
            {stale ? (
              <StatusBadge size="sm" tone="warning">
                {`No update for over ${staleHours} hours`}
              </StatusBadge>
            ) : null}
          </p>
          <p className="font-medium text-foreground">{c.personName}</p>
          <p className="text-sm text-muted-foreground">
            {[c.countryName ?? "Country not known", c.ownerName ? `Owner: ${c.ownerName}` : "No owner", `Checklist ${c.progress.done} of ${c.progress.total}`].join(" · ")}
          </p>
          <p className="text-sm text-muted-foreground">
            Opened <DateText value={c.createdAt} mode="datetime" /> · Last update <RelativeTime value={c.lastUpdateAt} />
            {c.closedAt ? (
              <>
                {" "}
                · Closed <DateText value={c.closedAt} mode="datetime" />
              </>
            ) : null}
          </p>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href={`${EMERGENCIES_PATH}/${c.id}`}>
            Open<span className="sr-only"> {c.code}</span>
          </Link>
        </Button>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Emergency cases"
        description="Workers abroad in hospital, in a legal problem, missing, or who died. Each case has a checklist for its kind, the official contacts (Indian embassy or consulate, MADAD, the insurer's helpline) and a timeline. Staff only; every case view is logged."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Emergency cases" }]}
        actions={[{ label: "Open a case", href: `${EMERGENCIES_PATH}/new`, icon: <Plus aria-hidden="true" /> }]}
      />
      <LinkTabs
        label="Emergency case status"
        activeHref={`${EMERGENCIES_PATH}?status=${status}`}
        items={EMERGENCY_CASE_STATUSES.map((s) => ({ href: `${EMERGENCIES_PATH}?status=${s}`, label: EMERGENCY_STATUS_LABELS[s], count: counts[s] }))}
      />
      {items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="emergency-case-list">
          {items.map(row)}
        </ul>
      ) : (
        <EmptyState icon={<Ambulance />} title={EMPTY[status].title} description={EMPTY[status].description} />
      )}
    </div>
  );
}
