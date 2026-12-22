import { Hourglass, ListOrdered, Ticket } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AutoRefresh } from "@/components/analytics-dashboard/auto-refresh";
import { CounterPanel, type CounterState } from "@/components/admin/walkin-queue/counter-panel";
import { DayForm } from "@/components/admin/walkin-queue/day-form";
import { DaySummaryCard } from "@/components/admin/walkin-queue/day-summary";
import { GiveTokenForm } from "@/components/admin/walkin-queue/give-token-form";
import { LinksCard } from "@/components/admin/walkin-queue/links-card";
import { SlotsCard } from "@/components/admin/walkin-queue/slots-card";
import { TokenList } from "@/components/admin/walkin-queue/token-lists";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatClock, formatSlotDate } from "@/modules/bookings/rules";
import { requireStaff } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { getQueueDesk, listIssuableBookings } from "@/modules/walkin-queue/queries";
import { isFinished } from "@/modules/walkin-queue/rules";
import { DAY_STATUS_LABELS, DAY_STATUS_TONE, QUEUE_ADMIN_PATH, QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";
import { queueLinkUrl } from "@/modules/walkin-queue/tokens";
import { RecordBranchCard } from "@/components/admin/branches/record-branch-card";

export const metadata: Metadata = { title: "Token queue desk" };

/** The desk refreshes itself this often while the queue is open (door tokens and other desks' calls). */
const DESK_REFRESH_MS = 10_000;

/**
 * The front desk of one queue: counters with Call next, give a token (from a booking or a walk-in), the waiting list,
 * people set aside, the screen and door links, the day's tests and interviews, and the end-of-day counts.
 */
export default async function QueueDeskPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("ops.walkin_queue");
  const ctx = await requireStaff(QUEUE_PERMISSION);
  const now = new Date();
  const desk = await getQueueDesk(ctx, (await params).id, now);
  if (!desk) notFound();
  const { day, slots, tokens, summary } = desk;
  const open = day.status === "open";
  const canGive = open && desk.isToday;
  const [bookings, doorOn] = await Promise.all([canGive ? listIssuableBookings(ctx, day) : [], featureOn("ops.walkin_queue_self_service")]);

  const slotTitles = Object.fromEntries(slots.map((s) => [s.id, s.title]));
  const slotOptions = slots.map((s) => ({ value: s.id, label: `${s.title} (${formatClock(s.startTime)})` }));
  const waiting = tokens.filter((t) => t.status === "waiting");
  const setAside = tokens.filter((t) => t.status === "skipped" || t.status === "no_show");
  // While open, skipped and did-not-come people have their own list (they can be put back); after closing they are done too.
  const done = tokens.filter((t) => isFinished(t.status) && !(open && setAside.includes(t))).sort((a, b) => b.number - a.number);
  const counters: CounterState[] = day.counters.map((name) => {
    const current = tokens.filter((t) => t.status === "called" && t.counter === name).sort((a, b) => (b.calledAt?.getTime() ?? 0) - (a.calledAt?.getTime() ?? 0))[0];
    return {
      name,
      current: current ? { tokenId: current.id, number: current.number, firstName: current.firstName, slotTitle: current.slotId ? (slotTitles[current.slotId] ?? null) : null, callCount: current.callCount } : null,
    };
  });
  const listProps = { dayId: day.id, slotTitles, slotOptions, defaultTrade: slots[0]?.trade ?? "", canContact: desk.canContact, open, now };

  return (
    <div className="space-y-6">
      <PageHeader
        title={day.title ?? "Token queue"}
        eyebrow={formatSlotDate(day.date)}
        backLink={{ href: QUEUE_ADMIN_PATH, label: "Token queue" }}
        status={<StatusBadge tone={DAY_STATUS_TONE[day.status]}>{DAY_STATUS_LABELS[day.status]}</StatusBadge>}
        description={day.venue}
        meta={open ? <AutoRefresh intervalMs={DESK_REFRESH_MS} asOf={now.toISOString()} /> : undefined}
      />
      {open && !desk.isToday ? (
        <Callout tone="info" title="Prepared for another day">
          This queue is for {formatSlotDate(day.date)}. Tokens can be given on that day. You can already {doorOn ? "print the door poster and " : ""}set up the screen.
        </Callout>
      ) : null}
      {!open ? (
        <Callout tone="neutral" title="Closed for the day">
          Closed{desk.closedByName ? ` by ${desk.closedByName}` : " automatically after the day"}. People still waiting were counted as not seen.
        </Callout>
      ) : null}

      {open ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <SectionCard title="Counters and rooms" headingLevel="h2" icon={<ListOrdered />}>
              <CounterPanel dayId={day.id} counters={counters} slotOptions={slotOptions} waiting={waiting.length} />
              <details className="mt-4 border-t border-border pt-2">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground underline-offset-4 hover:underline">Change the heading or the counters</summary>
                <div className="pt-2">
                  <DayForm mode="edit" id={day.id} defaults={{ title: day.title ?? "", counters: day.counters }} />
                </div>
              </details>
            </SectionCard>
            {canGive ? (
              <SectionCard title="Give a token" headingLevel="h2" icon={<Ticket />}>
                <GiveTokenForm
                  dayId={day.id}
                  bookingOptions={bookings.map((b) => ({ value: b.id, label: `${b.name} · ${b.code}`, description: b.slotTitle, keywords: [b.code, b.trade] }))}
                  slotOptions={slotOptions}
                  defaultTrade={listProps.defaultTrade}
                />
              </SectionCard>
            ) : null}
          </div>
          <div className="space-y-6">
            <SectionCard title={`Waiting (${waiting.length})`} description="In queue order. People put back go to the end." headingLevel="h2" icon={<Hourglass />}>
              <TokenList {...listProps} tokens={waiting} empty="Nobody is waiting." testId="waiting-list" />
            </SectionCard>
            {setAside.length ? (
              <SectionCard title={`Skipped or did not come (${setAside.length})`} description="Back to waiting puts the person at the end of the queue." headingLevel="h2">
                <TokenList {...listProps} tokens={setAside} empty="" testId="set-aside-list" />
              </SectionCard>
            ) : null}
          </div>
        </div>
      ) : null}

      {open ? <LinksCard dayId={day.id} displayUrl={queueLinkUrl("display", day)} doorUrl={queueLinkUrl("door", day)} doorOpen={day.doorOpen} /> : null}
      <SlotsCard ctx={ctx} slots={slots} />
      <RecordBranchCard ctx={ctx} kind="queue_day" recordId={day.id} />
      <DaySummaryCard dayId={day.id} summary={summary} open={open} />
      <SectionCard title={`Done (${done.length})`} headingLevel="h2">
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground underline-offset-4 hover:underline">Show the finished tokens</summary>
          <TokenList {...listProps} tokens={done} empty="No finished tokens yet." testId="done-list" />
        </details>
      </SectionCard>
    </div>
  );
}
