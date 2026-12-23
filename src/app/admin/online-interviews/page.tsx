import { Video } from "lucide-react";
import type { Metadata } from "next";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { parsePage, sp as pick, type SearchParams } from "@/lib/http";
import { formatSlotDate, formatTimeRange } from "@/modules/bookings/rules";
import { BOOKINGS_ADMIN_PATH, SLOT_STATUS_LABELS, SLOT_STATUS_TONE } from "@/modules/bookings/schemas";
import { requireStaff } from "@/modules/identity/authz";
import { listOnlineDays, type OnlineDayListItem } from "@/modules/online-interviews/queries";
import { zoneCity } from "@/modules/online-interviews/rules";
import { listWhenSchema, ONLINE_ADMIN_PATH, ONLINE_FEATURES, ONLINE_PERMISSION, slotAdminPath } from "@/modules/online-interviews/schemas";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Online interviews" };

const JOINS_SHORT = { office: "At our office", own_phone: "Own phone" } as const;

/** The employer email column: sent, waiting, or none (and nothing while reminders are off). */
function emailBadge(d: OnlineDayListItem, remindersOn: boolean) {
  if (!d.hasEmployerEmail) return <span className="text-sm text-muted-foreground">No email</span>;
  if (d.employerRemindedAt) return <StatusBadge size="sm" tone="success">Emailed</StatusBadge>;
  return <StatusBadge size="sm" tone="neutral">{remindersOn ? "Waiting" : "Reminders off"}</StatusBadge>;
}

/**
 * Online interview days: interview days with a video link, upcoming (today on) or past. Each opens the day, where the
 * Online interview card holds the link, the times and the call results.
 */
export default async function OnlineInterviewsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature(...ONLINE_FEATURES);
  const ctx = await requireStaff(ONLINE_PERMISSION);
  const raw = await searchParams;
  const { when } = listWhenSchema.parse({ when: pick(raw, "when") });
  const [result, remindersOn] = await Promise.all([listOnlineDays(ctx, when, parsePage(raw, { defaultSize: 25 })), featureOn("ops.online_interview_reminders")]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Online interviews"
        description="Interview days held by video: the employer's meeting link, their time zone, a time for each person in both time zones, reminders and how each call went. Set one up on an interview day's page (Test & training bookings)."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Online interviews" }]}
      />
      <LinkTabs
        label="Which days"
        items={[
          { href: ONLINE_ADMIN_PATH, label: "Upcoming" },
          { href: `${ONLINE_ADMIN_PATH}?when=past`, label: "Past" },
        ]}
      />
      <DataTable
        caption={when === "past" ? "Past online interview days" : "Upcoming online interview days"}
        rows={result.items}
        getRowId={(d) => d.slotId}
        rowLink={(d) => ({ href: slotAdminPath(d.slotId), label: `Open ${d.title} on ${formatSlotDate(d.date)}` })}
        columns={[
          {
            id: "day",
            header: "Interview day",
            primary: true,
            cell: (d) => (
              <div className="min-w-0">
                <p className="font-medium text-navy">{d.title}</p>
                <p className="text-sm text-foreground">
                  {formatSlotDate(d.date, "short")}, {formatTimeRange(d.startTime, d.endTime)} India time
                </p>
                <p className="text-xs text-muted-foreground">{d.code}</p>
              </div>
            ),
          },
          {
            id: "employer",
            header: "Employer",
            cell: (d) => (
              <div className="min-w-0">
                <p className="text-foreground">{d.employerName ?? <span className="text-muted-foreground">Not given</span>}</p>
                <p className="text-xs text-muted-foreground">{zoneCity(d.employerTimeZone)} time</p>
              </div>
            ),
          },
          { id: "joins", header: "Workers join", hideOnMobile: true, cell: (d) => JOINS_SHORT[d.workerJoins] },
          {
            id: "people",
            header: "People",
            cell: (d) => (
              <span className="text-sm tabular-nums">
                {d.timed} of {d.people} with a time{d.joined ? ` · ${d.joined} joined` : ""}
              </span>
            ),
          },
          { id: "email", header: "Employer email", hideOnMobile: true, cell: (d) => emailBadge(d, remindersOn) },
          {
            id: "status",
            header: "Day",
            cell: (d) => (
              <StatusBadge size="sm" tone={SLOT_STATUS_TONE[d.slotStatus]}>
                {SLOT_STATUS_LABELS[d.slotStatus]}
              </StatusBadge>
            ),
          },
        ]}
        empty={
          <EmptyState
            icon={<Video />}
            title={when === "past" ? "No past online interviews" : "No upcoming online interviews"}
            description={when === "past" ? "Online interview days appear here after their date." : "Open an interview day and use its Online interview card to add the employer's meeting link."}
            primaryAction={when === "past" ? undefined : { label: "Open interview days", href: BOOKINGS_ADMIN_PATH }}
          />
        }
        footer={<Pagination pathname={ONLINE_ADMIN_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="days" />}
      />
    </div>
  );
}
