import type { Metadata } from "next";
import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { listTodayAttendance, type TodayAttendanceItem } from "@/modules/training/batch-days";
import { classDaysLabel, classTimeText } from "@/modules/training/timetable";

export const metadata: Metadata = { title: "Today's attendance · Training" };

function classToday(item: TodayAttendanceItem) {
  if (!item.hasTimetable) return <span className="text-muted-foreground">No timetable</span>;
  const when = classTimeText(item.batch.classStartTime, item.batch.classEndTime);
  return item.isClassDay ? (
    <span>
      Yes{when ? <span className="text-muted-foreground">, {when}</span> : null}
    </span>
  ) : (
    <span className="text-muted-foreground">No ({classDaysLabel(item.batch.classDays, "en-GB")})</span>
  );
}

function markedBadge(item: TodayAttendanceItem) {
  if (item.trainees === 0) return <span className="text-muted-foreground">No trainees</span>;
  const tone = item.marked >= item.trainees ? "success" : item.marked > 0 || !item.isClassDay ? "neutral" : "warning";
  return (
    <StatusBadge size="sm" tone={tone}>
      {item.marked} of {item.trainees} marked
    </StatusBadge>
  );
}

/** /admin/training/attendance: every running Venkat Sai batch with today's register state (in each batch's own time zone). */
export default async function TodayAttendancePage() {
  const staff = await requireStaff(["training.view", "training.manage"], "any");
  await requireFeature("training.batch_attendance");
  const items = await listTodayAttendance(staff);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Today's attendance"
        description="Running Venkat Sai batches and whether today's register has been taken. Open a batch to mark who came."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Training", href: "/admin/training" }, { label: "Today's attendance" }]}
      />
      <SectionCard title="Running batches">
        <DataTable
          caption="Running batches and today's register"
          rows={items}
          getRowId={(r) => r.batch.id}
          columns={[
            {
              id: "batch",
              header: "Batch",
              primary: true,
              cell: (r) => (
                <span className="grid gap-0.5">
                  <span className="font-medium">{r.batch.title}</span>
                  <span className="font-mono text-xs text-muted-foreground">{r.batch.code}</span>
                </span>
              ),
            },
            { id: "course", header: "Course", hideOnMobile: true, cell: (r) => r.courseTitle },
            { id: "trade", header: "Trade", hideOnMobile: true, cell: (r) => r.batch.trade ?? "—" },
            { id: "class", header: "Class today", cell: classToday },
            { id: "marked", header: "Register", cell: markedBadge },
            {
              id: "open",
              header: "Action",
              align: "right",
              cell: (r) => (
                <Link
                  href={`/admin/training/batches/${r.batch.id}/attendance?date=${r.today}`}
                  className="font-medium text-teal-strong underline-offset-4 hover:underline"
                  data-testid="take-attendance"
                >
                  Take attendance<span className="sr-only"> for {r.batch.code}</span>
                </Link>
              ),
            },
          ]}
          empty={<EmptyState size="sm" variant="plain" title="No batch is running today" description="Batches appear here once they are marked as in progress." />}
        />
      </SectionCard>
    </div>
  );
}
