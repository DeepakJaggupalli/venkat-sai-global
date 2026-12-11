import { Ban, FileText, MessageCircle, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, SearchInput } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { listBatches, openedToday } from "@/modules/whatsapp-batches/queries";
import {
  BATCH_OPEN_DAYS,
  BATCH_PERMISSIONS,
  BATCH_STATUS_LABELS,
  batchPath,
  LANGUAGE_LABELS,
  LIST_TABS,
  NEW_BATCH_PATH,
  OPT_OUTS_PATH,
  progressPercent,
  progressText,
  PURPOSE_LABELS,
  PURPOSE_TONE,
  SOURCE_LABELS,
  TEMPLATES_PATH,
  WHATSAPP_PATH,
} from "@/modules/whatsapp-batches/rules";
import { batchListFiltersSchema } from "@/modules/whatsapp-batches/schemas";

import { staffTimeZone } from "../../pipeline/_shared/server";

export const metadata: Metadata = { title: "WhatsApp messages" };

function tabHref(tab: (typeof LIST_TABS)[number], q: string | undefined): string {
  const params = new URLSearchParams({ tab });
  if (q) params.set("q", q);
  return `${WHATSAPP_PATH}?${params.toString()}`;
}

/**
 * WhatsApp messages: batches of the same message to many people. Staff open each chat in WhatsApp (click to chat),
 * send it themselves and tick it off; nothing is sent automatically.
 */
export default async function WhatsappBatchesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.whatsapp_batches");
  const ctx = await requireStaff([...BATCH_PERMISSIONS]);
  const sp = await searchParams;
  const filters = batchListFiltersSchema.parse({ tab: sp.tab, q: sp.q, page: sp.page });
  const [list, opened] = await Promise.all([listBatches(ctx, filters), openedToday(ctx)]);
  const tz = staffTimeZone(ctx);
  const canOpen = staffCan(ctx, "candidates.view_contact");

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp messages"
        description="Send the same message to many people from your own WhatsApp: pick people, pick a template, then open each chat, send it and tick it off. Nothing is sent automatically. Every opened chat is logged."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "WhatsApp messages" }]}
        actions={[
          { label: "New batch", href: NEW_BATCH_PATH, icon: <Plus /> },
          { label: "Templates", href: TEMPLATES_PATH, icon: <FileText />, variant: "outline" },
          { label: "Opt-outs", href: OPT_OUTS_PATH, icon: <Ban />, variant: "outline" },
        ]}
      />
      {canOpen ? (
        <p className="text-sm text-muted-foreground" data-testid="whatsapp-opened-today">
          Chats you opened today: {opened.count} of {opened.cap}
        </p>
      ) : null}
      <LinkTabs
        label="WhatsApp batches"
        activeHref={tabHref(filters.tab, filters.q)}
        items={LIST_TABS.map((tab) => ({ href: tabHref(tab, filters.q), label: BATCH_STATUS_LABELS[tab], count: list.tabCounts[tab] }))}
      />
      <FilterScope>
        <div className="space-y-4">
          <FilterBar label="Search batches" paramKeys={["q"]} search={<SearchInput label="Search batches" placeholder="Batch title" maxLength={80} />} />
          <FilterPendingRegion>
            {list.items.length ? (
              <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="whatsapp-batch-list">
                {list.items.map((b) => {
                  const percent = progressPercent(b.counts);
                  const progress = progressText(b.counts);
                  return (
                    <li key={b.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={batchPath(b.id)} className="font-medium hover:underline">
                            {b.title}
                          </Link>
                          <StatusBadge size="sm" tone={PURPOSE_TONE[b.purpose]}>
                            {PURPOSE_LABELS[b.purpose]}
                          </StatusBadge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {b.templateTitle} · {LANGUAGE_LABELS[b.language]} · {SOURCE_LABELS[b.sourceKind]}: {b.sourceLabel}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Started by {b.createdByName ?? "a former staff member"} on <DateText value={b.createdAt} mode="datetime" timeZone={tz} />
                          {b.closedAt ? (
                            <>
                              {" "}
                              · closed <DateText value={b.closedAt} mode="datetime" timeZone={tz} />
                            </>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-4 lg:w-96">
                        <div className="min-w-0 flex-1 space-y-1">
                          <Progress value={percent} aria-label={`Progress of ${b.title}`} aria-valuetext={progress} className="h-2" />
                          <p className="text-xs text-muted-foreground">{progress}</p>
                        </div>
                        <Button asChild size="sm" variant={b.status === "open" ? "default" : "outline"} className="min-h-11 md:min-h-7">
                          <Link href={batchPath(b.id)}>{b.status === "open" ? "Continue" : "View"}</Link>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<MessageCircle />}
                title={filters.q ? "No batches match" : filters.tab === "open" ? "No open batches" : "No closed batches"}
                description={
                  filters.q
                    ? "Try another title."
                    : filters.tab === "open"
                      ? "Start a batch from a requirement's matches, a shortlist, a booking slot, returning workers, the Applicants list or here."
                      : `Batches close when you finish them, or by themselves after ${BATCH_OPEN_DAYS} days.`
                }
                primaryAction={filters.tab === "open" && !filters.q ? { label: "New batch", href: NEW_BATCH_PATH } : undefined}
              />
            )}
          </FilterPendingRegion>
          <Pagination pathname={WHATSAPP_PATH} searchParams={sp} page={list.page} pageCount={list.pageCount} total={list.total} pageSize={list.pageSize} itemLabel="batches" />
        </div>
      </FilterScope>
    </div>
  );
}
