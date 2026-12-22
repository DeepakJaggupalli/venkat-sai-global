import { CalendarDays, School } from "lucide-react";
import type { Metadata } from "next";

import { driveStatus } from "@/components/institution/labels";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { CAMPUS_DRIVE_REQUEST_STATUSES, type CampusDriveRequestStatus } from "@/db/schema/campus-drive-requests";
import { parsePage, sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { CAMPUS_ADMIN_PATH, campusDriveAdminHref, campusRequestAdminHref, REQUEST_STATUS } from "@/modules/campus-drives/labels";
import { countWaitingRequests, listDrivesForStaff, listRequestsForStaff } from "@/modules/campus-drives/queries";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Campus drives" };

function preferred(from: string | null, to: string | null) {
  if (!from && !to) return "Any time";
  return (
    <span>
      {from ? <DateText value={from} dateOnly /> : "Any day"}
      {to && to !== from ? (
        <>
          {" to "}
          <DateText value={to} dateOnly />
        </>
      ) : null}
    </span>
  );
}

/**
 * Campus drives: ITIs and colleges ask for a drive (Requests); staff schedule it as a campus drive owned by the
 * institution or decline it with a reason. Drives lists every campus drive with People Portal registrations and
 * students who signed up by link.
 */
export default async function CampusDrivesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("training.view");
  await requireFeature("ops.campus_drives");
  const raw = await searchParams;
  const tab = sp(raw, "tab") === "drives" ? "drives" : "requests";
  const statusParam = sp(raw, "status");
  const status = (CAMPUS_DRIVE_REQUEST_STATUSES as readonly string[]).includes(statusParam ?? "") ? (statusParam as CampusDriveRequestStatus) : undefined;
  const page = parsePage(raw, { defaultSize: 25 });
  const waiting = await countWaitingRequests(ctx);

  const tabs = [
    { href: CAMPUS_ADMIN_PATH, label: "Requests", count: waiting },
    { href: `${CAMPUS_ADMIN_PATH}?tab=drives`, label: "Drives" },
  ];
  const statusTabs = [
    { href: CAMPUS_ADMIN_PATH, label: "All" },
    ...CAMPUS_DRIVE_REQUEST_STATUSES.map((s) => ({ href: `${CAMPUS_ADMIN_PATH}?status=${s}`, label: REQUEST_STATUS[s].label })),
  ];

  let content;
  if (tab === "drives") {
    const result = await listDrivesForStaff(ctx, page);
    content = (
      <DataTable
        caption="Campus drives"
        rows={result.items}
        getRowId={(d) => d.id}
        rowLink={(d) => ({ href: campusDriveAdminHref(d.id), label: `Open drive ${d.title}` })}
        columns={[
          {
            id: "title",
            header: "Drive",
            primary: true,
            cell: (d) => (
              <span className="block min-w-0">
                <span className="block font-medium text-foreground">{d.title}</span>
                <span className="block text-xs text-muted-foreground">{[d.institutionName ?? "Venkat Sai", d.employerName, d.code].filter(Boolean).join(" · ")}</span>
              </span>
            ),
          },
          { id: "date", header: "Date", cell: (d) => (d.driveDate ? <DateText value={d.driveDate} dateOnly /> : "Not set") },
          { id: "registrations", header: "People Portal", align: "right", hideOnMobile: true, cell: (d) => d.registrationCount },
          { id: "signups", header: "Link sign-ups", align: "right", cell: (d) => d.signupCount },
          { id: "capacity", header: "Places", align: "right", hideOnMobile: true, cell: (d) => d.capacity ?? "No limit" },
          {
            id: "status",
            header: "Status",
            cell: (d) => (
              <StatusBadge tone={driveStatus(d.status).tone} size="sm">
                {driveStatus(d.status).label}
              </StatusBadge>
            ),
          },
        ]}
        empty={<EmptyState icon={<CalendarDays aria-hidden="true" />} title="No campus drives yet" description="Schedule a request from an institution, or institutions plan their own drives in the Institution Portal." />}
        footer={<Pagination pathname={CAMPUS_ADMIN_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="drives" />}
      />
    );
  } else {
    const result = await listRequestsForStaff(ctx, { status }, page);
    content = (
      <div className="space-y-4">
        <LinkTabs label="Request status" items={statusTabs} activeHref={status ? `${CAMPUS_ADMIN_PATH}?status=${status}` : CAMPUS_ADMIN_PATH} />
        <DataTable
          caption="Campus drive requests"
          rows={result.items}
          getRowId={(r) => r.id}
          rowLink={(r) => ({ href: campusRequestAdminHref(r.id), label: `Open the request from ${r.institutionName}` })}
          columns={[
            {
              id: "institution",
              header: "Institution",
              primary: true,
              cell: (r) => (
                <span className="block min-w-0">
                  <span className="block font-medium text-foreground">{r.institutionName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.trades}</span>
                </span>
              ),
            },
            { id: "students", header: "Students", align: "right", cell: (r) => r.studentsExpected },
            { id: "dates", header: "Preferred dates", hideOnMobile: true, cell: (r) => preferred(r.preferredFrom, r.preferredTo) },
            { id: "received", header: "Received", hideOnMobile: true, cell: (r) => <DateText value={r.createdAt} /> },
            {
              id: "status",
              header: "Status",
              cell: (r) => (
                <StatusBadge tone={REQUEST_STATUS[r.status].tone} size="sm">
                  {REQUEST_STATUS[r.status].label}
                </StatusBadge>
              ),
            },
          ]}
          empty={
            <EmptyState
              icon={<School aria-hidden="true" />}
              title={status ? "No requests with this status" : "No drive requests yet"}
              description="ITIs and colleges ask for a campus drive from Placements in the Institution Portal. Their requests appear here."
            />
          }
          footer={<Pagination pathname={CAMPUS_ADMIN_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="requests" />}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campus drives"
        description="Drive requests from ITIs and colleges, the drives you scheduled, students who signed up by link and the results you share with the institution. Students never pay to sign up, attend or be selected."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Campus drives" }]}
      />
      <LinkTabs label="Campus drive sections" items={tabs} activeHref={tab === "drives" ? `${CAMPUS_ADMIN_PATH}?tab=drives` : CAMPUS_ADMIN_PATH} />
      {content}
    </div>
  );
}
