import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { DRIVE_MODE_LABELS, toOptions } from "@/components/institution/labels";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { declineDriveRequestAction, scheduleDriveRequestAction } from "@/modules/campus-drives/actions";
import { CAMPUS_ADMIN_PATH, campusDriveAdminHref, REQUEST_STATUS } from "@/modules/campus-drives/labels";
import { getRequestForStaff } from "@/modules/campus-drives/queries";
import { requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

export const metadata: Metadata = { title: "Campus drive request" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One drive request from an institution: what it asked for, then (training.manage) Schedule (the campus drive form of
 * the training module, prefilled from the request) or Decline with a reason the institution sees.
 */
export default async function CampusDriveRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff("training.view");
  await requireFeature("ops.campus_drives");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const request = await getRequestForStaff(ctx, id);
  if (!request) notFound();
  const canDecide = staffCan(ctx, "training.manage") && request.status === "requested" && !request.institutionDeleted;
  const status = REQUEST_STATUS[request.status];

  const scheduleFields: AdminFieldSpec[] = canDecide
    ? [
        { name: "title", label: "Title", required: true, defaultValue: `Campus drive at ${request.institutionName}`, wide: true },
        { name: "employerName", label: "Employer", optional: true, hint: "Only an employer that has agreed to take part." },
        { name: "mode", label: "Mode", kind: "select", required: true, options: toOptions(DRIVE_MODE_LABELS), defaultValue: "in_person" },
        { name: "driveDate", label: "Drive date", kind: "date", optional: true, defaultValue: request.preferredFrom },
        { name: "driveEndDate", label: "End date", kind: "date", optional: true, defaultValue: request.preferredTo },
        { name: "registrationDeadline", label: "Sign-ups close", kind: "date", optional: true, hint: "On or before the drive date." },
        { name: "capacity", label: "Places", kind: "number", optional: true, min: 1, defaultValue: request.studentsExpected, hint: "People Portal registrations and link sign-ups together." },
        { name: "openings", label: "Openings", kind: "number", optional: true, min: 1 },
        { name: "venue", label: "Venue", optional: true, defaultValue: request.venue, wide: true },
        { name: "countryCode", label: "Country", kind: "search-select", optional: true, options: await countryOptions(), defaultValue: "IN", allowClear: true },
        { name: "city", label: "City", optional: true },
        { name: "eligibility", label: "Who can sign up", kind: "textarea", optional: true, defaultValue: request.trades, rows: 2 },
        { name: "description", label: "Description", kind: "textarea", optional: true, rows: 3 },
        { name: "isPublic", label: "Also list it on the public events page (verified institutions only)", kind: "checkbox", defaultValue: false },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Drive request from ${request.institutionName}`}
        status={<StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Campus drives", href: CAMPUS_ADMIN_PATH }, { label: "Request" }]}
      />

      {request.status === "scheduled" && request.driveId ? (
        <Callout tone="success" title="Scheduled">
          <Link href={campusDriveAdminHref(request.driveId)} className="font-medium underline underline-offset-4">
            Open the drive{request.driveTitle ? `: ${request.driveTitle}` : ""}
          </Link>
        </Callout>
      ) : null}
      {request.status === "declined" ? (
        <Callout tone="warning" title="Declined">
          {request.declineReason}
        </Callout>
      ) : null}
      {request.institutionDeleted ? (
        <Callout tone="warning" title="The institution was removed">
          This request can no longer be scheduled.
        </Callout>
      ) : null}

      <SectionCard title="What the institution asked for">
        <KeyValueList
          columns={2}
          items={[
            { label: "Institution", value: request.institutionName },
            { label: "Students expected", value: request.studentsExpected },
            { label: "Trades or courses", value: request.trades, fullWidth: true },
            {
              label: "Preferred dates",
              value:
                request.preferredFrom || request.preferredTo ? (
                  <span>
                    {request.preferredFrom ? <DateText value={request.preferredFrom} dateOnly /> : "Any day"}
                    {request.preferredTo ? (
                      <>
                        {" to "}
                        <DateText value={request.preferredTo} dateOnly />
                      </>
                    ) : null}
                  </span>
                ) : (
                  "Any time"
                ),
            },
            { label: "Venue", value: request.venue },
            { label: "Notes", value: request.notes, fullWidth: true },
            { label: "Sent", value: <DateText value={request.createdAt} /> },
            { label: "Sent by", value: request.requestedByName },
            ...(request.decidedAt ? [{ label: "Decided", value: <DateText value={request.decidedAt} /> }, { label: "Decided by", value: request.decidedByName }] : []),
          ]}
        />
      </SectionCard>

      {canDecide ? (
        <SectionCard title="Schedule the drive" description="Creates a planned campus drive owned by the institution. The institution is told and sees it in Placements. Make the student sign-up link on the drive page next.">
          <ActionForm action={scheduleDriveRequestAction} hidden={{ requestId: request.id }} fields={scheduleFields} columns={2} submitLabel="Schedule the drive" pendingLabel="Scheduling…" successHref={`${CAMPUS_ADMIN_PATH}/{id}`} testId="campus-schedule" />
          <div className="mt-6 border-t border-border pt-4">
            <ActionDialog
              title="Decline this request"
              description="The institution sees your reason in the Institution Portal and by email."
              trigger={
                <Button variant="outline" size="sm">
                  Decline with a reason
                </Button>
              }
            >
              <ActionForm
                action={declineDriveRequestAction}
                hidden={{ id: request.id }}
                fields={[{ name: "reason", label: "Reason", kind: "textarea", required: true, rows: 3, hint: "Be clear and polite, for example: no employer is hiring these trades this month." }]}
                submitLabel="Decline the request"
                submitVariant="destructive"
              />
            </ActionDialog>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
