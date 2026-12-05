import { Eye, EyeOff, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { env } from "@/lib/env";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { STAFF_VERIFICATION_STATE_HINTS, STAFF_VERIFICATION_STATE_LABELS, STAFF_VERIFICATION_STATE_TONES } from "@/modules/staff-check/labels";
import { STAFF_CHECK_ADMIN_PATH } from "@/modules/staff-check/links";
import { getStaffVerification } from "@/modules/staff-check/queries";

import { removeStaffVerificationAction, saveStaffVerificationAction, setStaffVerificationListedAction } from "../../actions";
import { verificationFields } from "../../_components/verification-fields";

export const metadata: Metadata = { title: "Verify our staff: team member" };

/** One listed team member (users.view): edit, hide, show or remove with users.manage; read-only otherwise. */
export default async function StaffVerificationPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff("users.view");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const entry = await getStaffVerification(ctx, id);
  if (!entry) notFound();
  const canManage = staffCan(ctx, "users.manage");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const list = (values: string[]) => (values.length ? values.join(", ") : null);

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="site.staff_check" />
      <PageHeader
        title={entry.publicName}
        description={entry.publicRole}
        status={<StatusBadge tone={STAFF_VERIFICATION_STATE_TONES[entry.state]}>{STAFF_VERIFICATION_STATE_LABELS[entry.state]}</StatusBadge>}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Verify our staff", href: STAFF_CHECK_ADMIN_PATH }, { label: entry.publicName }]}
      />
      <Callout tone={entry.state === "shown" ? "success" : entry.state === "hidden" ? "neutral" : "warning"}>{STAFF_VERIFICATION_STATE_HINTS[entry.state]}</Callout>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        {canManage ? (
          <SectionCard title="Public name, role and contacts">
            <ActionForm action={saveStaffVerificationAction} fields={verificationFields({ entry })} hidden={{ id: entry.id }} submitLabel="Save" testId="staff-verification-form" />
          </SectionCard>
        ) : (
          <SectionCard title="Public name, role and contacts">
            <KeyValueList
              items={[
                { label: "Public name", value: entry.publicName },
                { label: "Role", value: entry.publicRole },
                { label: "Official phone numbers", value: list(entry.identifiers.phone) },
                { label: "Official email addresses", value: list(entry.identifiers.email) },
                { label: "Staff ID card numbers", value: list(entry.identifiers.staff_id) },
              ]}
              emptyText="None"
            />
          </SectionCard>
        )}
        <div className="space-y-6">
          <SectionCard title="Record">
            <KeyValueList
              dense
              items={[
                { label: "Staff account", value: entry.accountName },
                { label: "Added", value: <DateText value={entry.createdAt} timeZone={timeZone} />, hint: entry.createdByName ? `by ${entry.createdByName}` : undefined },
                { label: "Last changed", value: <DateText value={entry.updatedAt} timeZone={timeZone} />, hint: entry.updatedByName ? `by ${entry.updatedByName}` : undefined },
              ]}
            />
          </SectionCard>
          {canManage ? (
            <SectionCard title="Public check">
              <div className="flex flex-wrap gap-2">
                {entry.isListed ? (
                  <ActionButton action={setStaffVerificationListedAction.bind(null, { id: entry.id, listed: false })} icon={<EyeOff aria-hidden="true" />} testId="hide-staff">
                    Hide
                  </ActionButton>
                ) : (
                  <ActionButton action={setStaffVerificationListedAction.bind(null, { id: entry.id, listed: true })} icon={<Eye aria-hidden="true" />} testId="show-staff">
                    Show
                  </ActionButton>
                )}
                <ActionButton
                  action={removeStaffVerificationAction.bind(null, { id: entry.id })}
                  icon={<Trash2 aria-hidden="true" />}
                  confirm={{ title: `Remove ${entry.publicName}?`, description: "The public check stops confirming this person and their contacts are deleted. Hide them instead if they may come back.", destructive: true, confirmLabel: "Remove" }}
                  testId="remove-staff"
                >
                  Remove
                </ActionButton>
              </div>
            </SectionCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
