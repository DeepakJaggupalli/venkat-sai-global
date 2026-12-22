import type { Metadata } from "next";

import { BranchForm } from "@/components/admin/branches/branch-form";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { BRANCHES_EDIT, BRANCHES_FEATURE, BRANCHES_PATH } from "@/modules/branches/labels";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "New branch" };

/** /admin/branches/new (settings.manage): one office location with its real address and numbers. */
export default async function NewBranchPage() {
  await requireStaff(BRANCHES_EDIT);
  await requireFeature(BRANCHES_FEATURE);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="New branch"
        description="Add an office with its real address and numbers. After saving you can add its staff."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Branches", href: BRANCHES_PATH }, { label: "New branch" }]}
      />
      <SectionCard title="Branch details">
        <BranchForm />
      </SectionCard>
    </div>
  );
}
