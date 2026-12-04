import { LifeBuoy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { HelpRequestStatus } from "@/db/schema/help-requests";
import { humanize } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/http";
import { HELP_KIND_LABELS, HELP_KIND_TONE, HELP_OUTCOME_LABELS, HELP_SOURCE_LABELS, HELP_STATUS_LABELS } from "@/modules/help-requests/labels";
import { countHelpRequests, listHelpRequests, type HelpRequestListItem } from "@/modules/help-requests/queries";
import { helpStatusParamSchema } from "@/modules/help-requests/schemas";
import { requireStaff } from "@/modules/identity/authz";

import { LastCheckin } from "./_components/last-checkin";
import { takeHelpRequestAction } from "./actions";

export const metadata: Metadata = { title: "Help requests" };

const TABS: HelpRequestStatus[] = ["open", "in_progress", "resolved"];
const PATH = "/admin/help-requests";

const EMPTY: Record<HelpRequestStatus, { title: string; description: string }> = {
  open: { title: "Nobody is waiting", description: "Requests appear here the moment a worker presses I need help." },
  in_progress: { title: "Nothing in progress", description: "Requests move here when someone presses Take it or is assigned." },
  resolved: { title: "No resolved requests yet", description: "Resolved requests stay here with what was done." },
};

/**
 * The urgent help queue: workers abroad who pressed "I need help" (check-in link or People Portal) and families who
 * cannot reach a worker. Waiting requests come first by urgency, then the oldest.
 */
export default async function HelpRequestsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  const params = await searchParams;
  const counts = await countHelpRequests(ctx);
  const parsed = helpStatusParamSchema.safeParse(sp(params, "status"));
  const status: HelpRequestStatus = parsed.success ? parsed.data : counts.open > 0 ? "open" : "in_progress";
  const items = await listHelpRequests(ctx, status);

  const row = (r: HelpRequestListItem) => (
    <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 p-4" data-testid="help-request-row">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <Link href={`${PATH}/${r.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
            {r.code}
          </Link>
          <StatusBadge size="sm" tone={HELP_KIND_TONE[r.kind]}>
            {HELP_KIND_LABELS[r.kind]}
          </StatusBadge>
          {r.presses > 1 ? <span className="text-xs font-medium text-danger-strong">Pressed {r.presses} times</span> : null}
        </p>
        <p className="font-medium text-foreground">
          {r.name ?? "Name not known"}
          {r.trade ? ` · ${r.trade}` : ""}
        </p>
        <p className="text-sm text-muted-foreground">
          {[r.countryName ?? "Country not known", r.employer, `${HELP_SOURCE_LABELS[r.source]}${r.familyRelation ? ` (${humanize(r.familyRelation)})` : ""}`].filter(Boolean).join(" · ")}
        </p>
        <p className="text-sm text-muted-foreground">
          Sent <RelativeTime value={r.createdAt} />
          {r.status === "resolved" ? (
            <>
              {" "}
              · Resolved <DateText value={r.resolvedAt} mode="datetime" />
              {r.outcome ? `: ${HELP_OUTCOME_LABELS[r.outcome]}` : ""}
            </>
          ) : (
            ` · ${r.assigneeName ? `Taken by ${r.assigneeName}` : "Nobody has taken it yet"}`
          )}
        </p>
        {r.lastCheckin ? (
          <p className="text-sm">
            <LastCheckin checkin={r.lastCheckin} />
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href={`${PATH}/${r.id}`}>
            Open<span className="sr-only"> {r.code}</span>
          </Link>
        </Button>
        {r.status === "open" ? (
          <ActionButton action={takeHelpRequestAction.bind(null, { id: r.id })} variant="default" testId="take-help-request">
            Take it<span className="sr-only"> {r.code}</span>
          </ActionButton>
        ) : null}
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="ops.help_requests" />
      <PageHeader
        title="Help requests"
        description="Workers abroad who pressed I need help, and families who cannot reach them. Press Take it, call or WhatsApp the worker, add notes and resolve with what happened. If nobody takes a request in time (Settings, Recruitment), everyone is reminded once."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Help requests" }]}
      />
      <LinkTabs
        label="Help request status"
        activeHref={`${PATH}?status=${status}`}
        items={TABS.map((s) => ({ href: `${PATH}?status=${s}`, label: HELP_STATUS_LABELS[s], count: counts[s] }))}
      />
      {items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="help-request-list">
          {items.map(row)}
        </ul>
      ) : (
        <EmptyState icon={<LifeBuoy />} title={EMPTY[status].title} description={EMPTY[status].description} />
      )}
    </div>
  );
}
