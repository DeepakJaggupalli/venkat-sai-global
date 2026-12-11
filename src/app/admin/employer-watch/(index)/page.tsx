import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ClearedMeta, FlagMeta } from "@/components/admin/employer-watch/flag-meta";
import { WatchBadge } from "@/components/admin/employer-watch/watch-badge";
import { ScorecardLink } from "@/components/admin/employer-scorecard/scorecard-link";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { sp, type SearchParams } from "@/lib/http";
import { WATCH_REASON_LABELS, WATCH_TAB_LABELS, WATCH_TABS, type WatchTab } from "@/modules/employer-watch/constants";
import { employerWatchCardHref, employerWatchListHref, employerWatchNewHref } from "@/modules/employer-watch/links";
import { listWatchFlags, watchTabCounts, type WatchListItem } from "@/modules/employer-watch/queries";
import { defaultWatchTab } from "@/modules/employer-watch/rules";
import { watchTabSchema } from "@/modules/employer-watch/schemas";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Employer watch list" };

const EMPTY: Record<WatchTab, { title: string; description: string }> = {
  do_not_send: { title: "No employer is marked Do not send", description: "Employers marked Do not send appear here. Staff cannot move workers forward for them." },
  watch: { title: "No employer is on Watch", description: "Employers on Watch appear here. Staff see a warning before sending workers to them." },
  cleared: { title: "No cleared flags yet", description: "Cleared flags stay here as history, with who cleared them and why." },
};

/**
 * Employer watch list (orgs.view or candidates.manage): active Do not send and Watch flags, and cleared flags as
 * history. Internal only. Flags are added from an employer's page, here, or from a worker's check-in or help request.
 */
export default async function EmployerWatchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(["orgs.view", "candidates.manage"], "any");
  await requireFeature("ops.employer_watch");
  const params = await searchParams;
  const counts = await watchTabCounts(ctx);
  const tab = watchTabSchema.parse(sp(params, "tab")) ?? defaultWatchTab(counts);
  const items = await listWatchFlags(ctx, tab);
  const canAdd = staffCan(ctx, ["orgs.manage", "candidates.manage"], "any");
  const canOpenEmployer = staffCan(ctx, "orgs.view");
  const canOpenCv = staffCan(ctx, "candidates.view");

  const row = (f: WatchListItem) => (
    <li key={f.id} className="space-y-2 p-4" data-testid="watch-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">
            {canOpenEmployer ? (
              <Link href={employerWatchCardHref(f.organizationId)} className="underline underline-offset-4">
                {f.organizationName}
              </Link>
            ) : (
              f.organizationName
            )}
            <WatchBadge level={f.level} />
            <ScorecardLink organizationId={f.organizationId} organizationName={f.organizationName} />
          </p>
          <p className="text-sm text-foreground">{WATCH_REASON_LABELS[f.reason]}</p>
        </div>
        {f.allowanceCount ? (
          <StatusBadge size="sm" tone="neutral">
            {f.allowanceCount} allowed anyway
          </StatusBadge>
        ) : null}
      </div>
      <p className="text-sm whitespace-pre-line text-foreground">{f.details}</p>
      <FlagMeta flag={f} canOpenCv={canOpenCv} />
      <ClearedMeta flag={f} />
    </li>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employer watch list"
        description="Employers that workers or staff reported problems with. Watch shows a warning wherever staff could send workers there. Do not send also blocks the steps that move workers forward, unless a manager allows one requirement or worker with a reason. Internal only: never tell employers, partners or workers."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Employer watch list" }]}
        actions={canAdd ? [{ label: "Add an employer", href: employerWatchNewHref() }] : undefined}
      />
      <LinkTabs
        label="Watch list views"
        items={WATCH_TABS.map((t) => ({ href: employerWatchListHref(t), label: WATCH_TAB_LABELS[t], count: counts[t] }))}
        activeHref={employerWatchListHref(tab)}
      />
      {items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="watch-list">
          {items.map(row)}
        </ul>
      ) : (
        <EmptyState icon={<ShieldAlert />} title={EMPTY[tab].title} description={EMPTY[tab].description} />
      )}
    </div>
  );
}
