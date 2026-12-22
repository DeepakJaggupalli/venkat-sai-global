import { School } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { CAMPUS_DRIVE_STUDENTS_MAX } from "@/db/schema/campus-drive-requests";
import { formatDate } from "@/lib/format";
import { parsePage } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { createDriveRequestAction, withdrawDriveRequestAction } from "@/modules/campus-drives/actions";
import { INSTITUTION_REQUESTS_PATH, institutionDriveHref, REQUEST_STATUS } from "@/modules/campus-drives/labels";
import { listInstitutionRequests } from "@/modules/campus-drives/queries";
import { earliestRequestDate } from "@/modules/campus-drives/service";
import { requireFeature } from "@/modules/settings/feature-gate";

import type { SearchParams } from "../_lib/params";

export const metadata: Metadata = { title: "Drive requests" };

/**
 * Drive requests (institution.drive_requests): the institution asks Venkat Sai for a campus drive (trades, students,
 * preferred dates). The office schedules it (it then appears in Placements with a student sign-up link) or declines it
 * with a reason. A request still waiting can be withdrawn.
 */
export default async function InstitutionDriveRequestsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireOrgMember("institution", "institution.placements.manage");
  await requireFeature("institution.drive_requests");
  const sp = await searchParams;
  const [result, earliest] = await Promise.all([listInstitutionRequests(ctx, parsePage(sp)), earliestRequestDate()]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Drive requests"
        description="Ask Venkat Sai to hold a campus recruitment drive for your students. Students never pay anything to sign up, attend or be selected, and a drive does not promise jobs."
        breadcrumbs={[{ label: "Institution", href: "/institution" }, { label: "Placements", href: "/institution/placements" }, { label: "Drive requests" }]}
      />

      <SectionCard title="Request a drive" description={`Choose dates from ${formatDate(earliest, { timeZone: "UTC" })} onwards so the office has time to find employers and plan.`}>
        <ActionForm
          action={createDriveRequestAction}
          columns={2}
          resetOnSuccess
          fields={[
            { name: "trades", label: "Trades or courses", required: true, wide: true, hint: "For example: ITI Welder, Fitter, Electrician (final year).", placeholder: "ITI Welder, Fitter" },
            { name: "studentsExpected", label: "Students expected", kind: "number", required: true, min: 1, max: CAMPUS_DRIVE_STUDENTS_MAX },
            { name: "venue", label: "Venue", optional: true, hint: "Your campus by default." },
            { name: "preferredFrom", label: "Preferred from", kind: "date", optional: true },
            { name: "preferredTo", label: "Preferred to", kind: "date", optional: true },
            { name: "notes", label: "Notes for the office", kind: "textarea", optional: true, rows: 3, hint: "Anything that helps us plan, such as hall size or exam dates to avoid." },
          ]}
          submitLabel="Send the request"
          pendingLabel="Sending…"
          testId="drive-request-form"
        />
      </SectionCard>

      <DataTable
        caption="Your drive requests"
        rows={result.items}
        getRowId={(r) => r.id}
        columns={[
          {
            id: "trades",
            header: "Request",
            primary: true,
            cell: (r) => (
              <span className="block min-w-0">
                <span className="block font-medium text-foreground">{r.trades}</span>
                <span className="block text-xs text-muted-foreground">
                  {r.studentsExpected} students · sent <DateText value={r.createdAt} />
                </span>
              </span>
            ),
          },
          {
            id: "dates",
            header: "Preferred dates",
            hideOnMobile: true,
            cell: (r) =>
              r.preferredFrom || r.preferredTo ? (
                <span>
                  {r.preferredFrom ? <DateText value={r.preferredFrom} dateOnly /> : "Any day"}
                  {r.preferredTo ? (
                    <>
                      {" to "}
                      <DateText value={r.preferredTo} dateOnly />
                    </>
                  ) : null}
                </span>
              ) : (
                "Any time"
              ),
          },
          {
            id: "status",
            header: "Status",
            cell: (r) => (
              <span className="block min-w-0 space-y-1">
                <StatusBadge tone={REQUEST_STATUS[r.status].tone} size="sm">
                  {REQUEST_STATUS[r.status].label}
                </StatusBadge>
                {r.status === "declined" && r.declineReason ? <span className="block text-xs text-muted-foreground">Reason: {r.declineReason}</span> : null}
                {r.status === "scheduled" && r.driveId ? (
                  <Link href={institutionDriveHref(r.driveId)} className="block text-xs font-medium text-teal-strong underline underline-offset-4">
                    {r.driveTitle ?? "Open the drive"}
                    {r.driveDate ? ` · ${formatDate(r.driveDate, { timeZone: "UTC" })}` : ""}
                  </Link>
                ) : null}
              </span>
            ),
          },
          {
            id: "actions",
            header: <span className="sr-only">Actions</span>,
            align: "right",
            cell: (r) =>
              r.status === "requested" ? (
                <ActionButton
                  action={withdrawDriveRequestAction.bind(null, { id: r.id })}
                  variant="ghost"
                  confirm={{ title: "Withdraw this request?", description: "Venkat Sai will not plan this drive. You can send a new request at any time.", confirmLabel: "Withdraw", destructive: true }}
                >
                  Withdraw
                </ActionButton>
              ) : null,
          },
        ]}
        empty={<EmptyState icon={<School aria-hidden="true" />} title="No drive requests yet" description="Send a request above. You will be told here and by email when the office schedules or declines it." />}
        footer={<Pagination pathname={INSTITUTION_REQUESTS_PATH} searchParams={sp} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="requests" />}
      />
    </div>
  );
}
