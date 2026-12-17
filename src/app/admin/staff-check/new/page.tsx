import { UserCog } from "lucide-react";
import type { Metadata } from "next";

import { ActionForm } from "@/components/admin/action-form";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { STAFF_CHECK_ADMIN_PATH } from "@/modules/staff-check/links";
import { staffUserOptions } from "@/modules/staff-check/queries";

import { saveStaffVerificationAction } from "../actions";
import { verificationFields } from "../_components/verification-fields";

export const metadata: Metadata = { title: "Add a team member to Verify our staff" };

/** Add a team member the public check may confirm (users.manage), with their agreement. */
export default async function NewStaffVerificationPage() {
  const ctx = await requireStaff("users.manage");
  await requireFeature("site.staff_check");
  const staff = await staffUserOptions(ctx);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add a team member"
        description="Choose the staff account, type the name and role workers will see, and the official phone numbers, emails and staff ID card numbers that confirm this person. Ask the person first: the public page confirms their name and role to anyone who types one of these contacts."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Verify our staff", href: STAFF_CHECK_ADMIN_PATH }, { label: "Add a team member" }]}
      />
      {staff.length ? (
        <SectionCard className="max-w-2xl">
          <ActionForm action={saveStaffVerificationAction} fields={verificationFields({ staff })} submitLabel="Add team member" successHref={STAFF_CHECK_ADMIN_PATH} testId="staff-verification-form" />
        </SectionCard>
      ) : (
        <EmptyState icon={<UserCog />} title="Every active staff account is already listed" description="New team members appear here once they have an active staff account (Users)." primaryAction={{ label: "Back to Verify our staff", href: STAFF_CHECK_ADMIN_PATH }} />
      )}
    </div>
  );
}
