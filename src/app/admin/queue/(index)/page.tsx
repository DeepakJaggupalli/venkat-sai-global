import { ListOrdered, Plus } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatSlotDate } from "@/modules/bookings/rules";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { listQueueDays, type QueueDayListItem } from "@/modules/walkin-queue/queries";
import { PAST_DAYS_LISTED } from "@/modules/walkin-queue/rules";
import { DAY_STATUS_LABELS, DAY_STATUS_TONE, QUEUE_ADMIN_PATH, QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";
import { BranchFilterLinks } from "@/components/admin/branches/branch-filter-links";
import { sp as pick, type SearchParams } from "@/lib/http";
import { branchFilterOptions, queueDayIdsForBranch } from "@/modules/branches/queries";
import { branchParamSchema } from "@/modules/branches/schemas";

export const metadata: Metadata = { title: "Token queue" };

function QueueTable({ rows, caption, empty }: { rows: QueueDayListItem[]; caption: string; empty: ReactNode }) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      getRowId={(d) => d.id}
      rowLink={(d) => ({ href: `${QUEUE_ADMIN_PATH}/${d.id}`, label: `Open the queue of ${formatSlotDate(d.date)} at ${d.venue}` })}
      columns={[
        {
          id: "date",
          header: "Date",
          primary: true,
          nowrap: true,
          cell: (d) => (
            <span className="font-medium text-foreground" data-testid="queue-row">
              {formatSlotDate(d.date)}
            </span>
          ),
        },
        {
          id: "venue",
          header: "Place",
          cell: (d) => (
            <div className="min-w-0">
              <p className="text-foreground">{d.venue}</p>
              {d.title ? <p className="text-xs text-muted-foreground">{d.title}</p> : null}
            </div>
          ),
        },
        { id: "status", header: "Status", cell: (d) => <StatusBadge size="sm" tone={DAY_STATUS_TONE[d.status]}>{DAY_STATUS_LABELS[d.status]}</StatusBadge> },
        { id: "issued", header: "Tokens", align: "right", cell: (d) => <span className="tabular-nums">{d.issued}</span> },
        { id: "waiting", header: "Waiting", align: "right", cell: (d) => <span className="tabular-nums">{d.waiting}</span> },
        { id: "served", header: "Served", align: "right", cell: (d) => <span className="tabular-nums">{d.served}</span> },
      ]}
      empty={empty}
    />
  );
}

/** Token queues: today and upcoming first, then the last 30 days with their counts. */
export default async function QueueListPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.walkin_queue");
  const ctx = await requireStaff(QUEUE_PERMISSION);
  // Branch filter (ops.branch_filters): only while options exist; off = every queue, as before.
  const [days, branchOptions, sp] = await Promise.all([listQueueDays(ctx), branchFilterOptions(ctx), searchParams]);
  const branch = branchOptions.length ? branchParamSchema.parse(pick(sp, "branch")) : undefined;
  const branchDayIds = branch ? await queueDayIdsForBranch(branch) : null;
  const inBranch = (d: QueueDayListItem) => !branchDayIds || branchDayIds.has(d.id);
  const [current, past] = [days.current.filter(inBranch), days.past.filter(inBranch)];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Token queue"
        description="On an interview or trade test day, give each person a token number, call them to a counter or room and show the numbers on the waiting-room screen. The screen shows numbers only, never names."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Token queue" }]}
        actions={[{ label: "Start a queue", href: `${QUEUE_ADMIN_PATH}/new`, icon: <Plus /> }]}
      />
      <BranchFilterLinks pathname={QUEUE_ADMIN_PATH} searchParams={sp} options={branchOptions} current={branch} />
      <SectionCard title="Today and upcoming" headingLevel="h2" flush>
        <QueueTable
          rows={current}
          caption="Open token queues"
          empty={
            <EmptyState
              icon={<ListOrdered />}
              title="No token queues yet"
              description="Start a queue on the day of an interview or trade test, or from the booking date's page."
              primaryAction={{ label: "Start a queue", href: `${QUEUE_ADMIN_PATH}/new` }}
            />
          }
        />
      </SectionCard>
      <SectionCard title={`Last ${PAST_DAYS_LISTED} days`} description="Closed queues keep their counts. First names and phone numbers on tokens are cleared after the days set in Settings, Recruitment." headingLevel="h2" flush>
        <QueueTable rows={past} caption="Past token queues" empty={<EmptyState icon={<ListOrdered />} title="No past queues" description="Queues appear here after their day." size="sm" />} />
      </SectionCard>
    </div>
  );
}
