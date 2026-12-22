import { Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { SignupLinkCard } from "@/components/campus-drives/signup-link-card";
import { DRIVE_MODE_LABELS, driveStatus, registrationStatus } from "@/components/institution/labels";
import { Callout } from "@/components/shared/callout";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { KeyValueList } from "@/components/shared/key-value-list";
import { MaskedValue } from "@/components/shared/masked-value";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { CAMPUS_DRIVE_SIGNUP_STATUSES } from "@/db/schema/campus-drive-requests";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { makeApplicantAction, revealSignupPhoneAction, setSignupStatusAction, shareDriveResultsAction, unshareDriveResultsAction } from "@/modules/campus-drives/actions";
import { CAMPUS_ADMIN_PATH, campusDriveAdminHref, campusRequestAdminHref, SIGNUP_STATUS } from "@/modules/campus-drives/labels";
import { getDriveForStaff, type SignupItem } from "@/modules/campus-drives/queries";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { setCampusDriveStatusAction } from "@/modules/training/actions";
import { listDriveRegistrations } from "@/modules/training/campus";

export const metadata: Metadata = { title: "Campus drive" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESULT_OPTIONS = CAMPUS_DRIVE_SIGNUP_STATUSES.map((value) => ({ value, label: SIGNUP_STATUS[value].label }));
const NEXT_STATUS: Record<string, { status: "open" | "planned" | "completed"; label: string }[]> = {
  planned: [{ status: "open", label: "Open the drive" }],
  open: [
    { status: "completed", label: "Mark completed" },
    { status: "planned", label: "Back to planned" },
  ],
};

function ResultDialog({ signup }: { signup: SignupItem }) {
  return (
    <ActionDialog
      title={`Result for ${signup.fullName}`}
      description={signup.shareResultWithInstitution ? "This student agreed that the result may be shared with the institution." : "This student did not agree to share the result with the institution."}
      trigger={
        <Button variant="outline" size="sm">
          Result
        </Button>
      }
    >
      <ActionForm
        action={setSignupStatusAction}
        hidden={{ id: signup.id }}
        fields={[
          { name: "status", label: "Result", kind: "select", required: true, options: RESULT_OPTIONS, defaultValue: signup.status },
          { name: "resultNote", label: "Short note", kind: "textarea", optional: true, rows: 2, defaultValue: signup.resultNote, hint: "Shared with the institution together with the result. No marks or personal remarks." },
        ]}
        submitLabel="Save result"
      />
    </ActionDialog>
  );
}

/**
 * One campus drive in the Command Centre: summary and status, the students' sign-up link, students who signed up by
 * link (masked numbers, logged reveal, result, make applicant), People Portal registrations and sharing the results
 * with the institution.
 */
export default async function CampusDriveAdminPage({ params }: { params: Promise<{ driveId: string }> }) {
  const ctx = await requireStaff("training.view");
  await requireFeature("ops.campus_drives");
  const { driveId } = await params;
  if (!UUID.test(driveId)) notFound();
  const detail = await getDriveForStaff(ctx, driveId);
  if (!detail) notFound();
  const { drive, link } = detail;
  const canManage = staffCan(ctx, "training.manage");
  const canReveal = staffCan(ctx, "candidates.view_contact");
  const canMakeApplicant = staffCan(ctx, "candidates.manage");
  const [on, registrations] = await Promise.all([enabledFeatures(), canManage ? listDriveRegistrations(ctx, drive.id) : Promise.resolve(null)]);
  const resultsOn = on.has("ops.campus_drive_results");
  const timeZone = ctx.user.timezone ?? undefined;
  const status = driveStatus(drive.status);
  const agreed = detail.signups.filter((s) => s.shareResultWithInstitution && s.status !== "withdrawn").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={drive.code}
        title={drive.title}
        description={[detail.institutionName ?? "Venkat Sai", drive.employerName].filter(Boolean).join(" · ")}
        status={<StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Campus drives", href: `${CAMPUS_ADMIN_PATH}?tab=drives` }, { label: drive.title }]}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={`${campusDriveAdminHref(drive.id)}/sheet`}>
              <Printer aria-hidden="true" /> Sign-in sheet
            </Link>
          </Button>
        }
      />
      {drive.status === "cancelled" ? (
        <Callout tone="danger" title="This drive was cancelled">
          {drive.cancellationReason ?? "Students and the institution can see that it was cancelled."}
        </Callout>
      ) : null}

      <SectionCard title="Details">
        <KeyValueList
          columns={2}
          items={[
            { label: "Date", value: drive.driveDate ? <DateText value={drive.driveDate} dateOnly /> : "Not set" },
            { label: "Sign-ups close", value: drive.registrationDeadline ? <DateText value={drive.registrationDeadline} dateOnly /> : null },
            { label: "Mode", value: DRIVE_MODE_LABELS[drive.mode] },
            { label: "Venue", value: [drive.venue, drive.city, drive.countryCode].filter(Boolean).join(", ") || null },
            { label: "Places taken", value: drive.capacity ? `${detail.placesTaken} of ${drive.capacity}` : detail.placesTaken },
            { label: "From a request", value: detail.requestId ? <Link href={campusRequestAdminHref(detail.requestId)} className="font-medium text-teal-strong underline underline-offset-4">Open the request</Link> : "No" },
            { label: "Who can sign up", value: drive.eligibility, fullWidth: true },
          ]}
        />
        {canManage && NEXT_STATUS[drive.status]?.length ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
            {NEXT_STATUS[drive.status]!.map((next) => (
              <ActionForm key={next.status} action={setCampusDriveStatusAction} hidden={{ driveId: drive.id, status: next.status, via: "admin" }} submitLabel={next.label} submitVariant="outline" />
            ))}
          </div>
        ) : null}
      </SectionCard>

      <SectionCard title="Student sign-up link" description="Students sign up from this link or its QR code without an account. Only people aged 18 or older; students never pay anything.">
        <SignupLinkCard detail={detail} canManage={canManage} signupOn={on.has("site.campus_drive_signup")} timeZone={timeZone} />
      </SectionCard>

      <SectionCard title="Students who signed up by link" description="Numbers are hidden; showing one is recorded in the access log. Sign-ups are removed automatically the days set in Settings after the drive." flush>
        <DataTable
          caption={`Link sign-ups for ${drive.title}`}
          rows={detail.signups}
          getRowId={(s) => s.id}
          columns={[
            {
              id: "name",
              header: "Student",
              primary: true,
              cell: (s) => (
                <span className="block min-w-0">
                  <span className="block font-medium text-foreground">{s.fullName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[s.tradeLabel, s.course].filter(Boolean).join(" · ")}</span>
                </span>
              ),
            },
            {
              id: "phone",
              header: "Mobile",
              hideOnMobile: true,
              cell: (s) => (canReveal ? <MaskedValue masked={s.phoneMasked} label="mobile number" kind="phone" onReveal={revealSignupPhoneAction.bind(null, { id: s.id })} /> : s.phoneMasked),
            },
            { id: "share", header: "Result to institute", hideOnMobile: true, cell: (s) => (s.shareResultWithInstitution ? "Agreed" : "Not agreed") },
            {
              id: "status",
              header: "Result",
              cell: (s) => (
                <span className="block min-w-0">
                  <StatusBadge tone={SIGNUP_STATUS[s.status].tone} size="sm">
                    {SIGNUP_STATUS[s.status].label}
                  </StatusBadge>
                  {s.resultNote ? <span className="mt-1 block text-xs text-muted-foreground">{s.resultNote}</span> : null}
                </span>
              ),
            },
            {
              id: "actions",
              header: <span className="sr-only">Actions</span>,
              align: "right",
              cell: (s) => (
                <div className="flex flex-wrap justify-end gap-2">
                  {canManage && drive.status !== "cancelled" ? <ResultDialog signup={s} /> : null}
                  {s.cvSubmissionId ? (
                    <Link href={`/admin/cv-submissions/${s.cvSubmissionId}`} className="text-sm font-medium text-teal-strong underline underline-offset-4">
                      Applicant
                    </Link>
                  ) : canMakeApplicant && s.status !== "withdrawn" ? (
                    <ActionButton
                      action={makeApplicantAction.bind(null, { id: s.id })}
                      confirm={{ title: `Make ${s.fullName} an applicant?`, description: "Their name, number and trade go to Applicants and CVs (or link to the applicant with the same number). They agreed to be contacted about suitable jobs.", confirmLabel: "Make applicant" }}
                    >
                      Make applicant
                    </ActionButton>
                  ) : null}
                </div>
              ),
            },
          ]}
          empty={
            <div className="p-5">
              <EmptyState size="sm" variant="plain" title="No sign-ups yet" description="Make the sign-up link and send it to the institution, or show the QR code on campus." />
            </div>
          }
        />
      </SectionCard>

      {registrations ? (
        <SectionCard title="People Portal registrations" description="Workers with an account who registered from the events page or their People Portal." flush>
          <DataTable
            caption={`People Portal registrations for ${drive.title}`}
            rows={registrations}
            getRowId={(r) => r.id}
            columns={[
              { id: "name", header: "Candidate", primary: true, cell: (r) => <span className="font-medium text-foreground">{r.candidateName}</span> },
              {
                id: "status",
                header: "Status",
                cell: (r) => (
                  <StatusBadge tone={registrationStatus(r.status).tone} size="sm">
                    {registrationStatus(r.status).label}
                  </StatusBadge>
                ),
              },
              { id: "registered", header: "Registered", hideOnMobile: true, cell: (r) => <DateText value={r.createdAt} /> },
            ]}
            empty={
              <div className="p-5">
                <EmptyState size="sm" variant="plain" title="No People Portal registrations" description="Public drives that are open appear on the events page." />
              </div>
            }
          />
        </SectionCard>
      ) : null}

      {drive.organizationId && resultsOn ? (
        <SectionCard title="Share results with the institution" description="The institution sees the name, trade, course, result and note of students who agreed. Never phone numbers.">
          {link?.resultsSharedAt ? (
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge tone="success">Shared</StatusBadge>
              <span className="text-sm text-muted-foreground">
                Since <DateText value={link.resultsSharedAt} mode="datetime" timeZone={timeZone} />
              </span>
              {canManage ? (
                <ActionButton
                  action={unshareDriveResultsAction.bind(null, { driveId: drive.id })}
                  variant="ghost"
                  confirm={{ title: "Take the results back?", description: "The institution then sees the sign-up count only. You can share again later.", confirmLabel: "Take back" }}
                >
                  Take back
                </ActionButton>
              ) : null}
            </div>
          ) : canManage ? (
            <ActionButton
              action={shareDriveResultsAction.bind(null, { driveId: drive.id })}
              variant="default"
              testId="campus-share-results"
              confirm={{ title: "Share the results?", description: `${agreed} student(s) agreed to share their result. The institution's placement team is told by email and in the portal.`, confirmLabel: "Share results" }}
            >
              Share results with the institution
            </ActionButton>
          ) : (
            <p className="text-sm text-muted-foreground">Not shared yet.</p>
          )}
        </SectionCard>
      ) : null}
    </div>
  );
}
