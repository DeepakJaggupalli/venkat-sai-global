import { BarChart3, MapPinned, Plus } from "lucide-react";
import type { Metadata } from "next";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { listStaffOptions } from "@/components/admin/queries";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  BRANCH_CONTACT_FEATURE,
  BRANCH_FILTERS_FEATURE,
  BRANCH_RECORDS_FEATURE,
  BRANCH_SETTING_KEYS,
  BRANCH_STATUS_LABELS,
  BRANCH_STATUS_TONES,
  BRANCH_SUMMARY_FEATURE,
  BRANCH_SUMMARY_PATH,
  BRANCH_SUMMARY_VIEW,
  BRANCHES_EDIT,
  BRANCHES_PATH,
  BRANCHES_VIEW,
  branchAdminPath,
} from "@/modules/branches/labels";
import { listBranches } from "@/modules/branches/queries";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { SettingsGroupCard } from "../settings/_components/settings-group-card";
import { loadSettingStates } from "../settings/_lib/settings-admin";

export const metadata: Metadata = { title: "Branches" };

/**
 * /admin/branches (settings.view): our office locations, each with its staff. Branches are closed, never deleted, so
 * old dates, queues and CVs keep their branch. Nothing is pre-filled: every office is added by staff.
 */
export default async function BranchesPage() {
  const ctx = await requireStaff(BRANCHES_VIEW);
  const [items, staff, settingStates, on] = await Promise.all([listBranches(ctx), listStaffOptions(), loadSettingStates(BRANCH_SETTING_KEYS), enabledFeatures()]);
  const canEdit = staffCan(ctx, BRANCHES_EDIT);
  const showSummary = on.has(BRANCH_SUMMARY_FEATURE) && staffCan(ctx, BRANCH_SUMMARY_VIEW);
  const assigned = new Set(items.flatMap((b) => b.members.map((m) => m.userId)));
  const unassigned = staff.filter((s) => !assigned.has(s.value));
  const actions = [
    ...(showSummary ? [{ label: "Branch summary", href: BRANCH_SUMMARY_PATH, icon: <BarChart3 />, variant: "outline" as const }] : []),
    ...(canEdit ? [{ label: "New branch", href: `${BRANCHES_PATH}/new`, icon: <Plus /> }] : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches"
        description="Our office locations and the staff at each. Test and training dates, token queues and CVs can carry a branch, lists can be filtered by it, and the contact page can list the branches."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Branches" }]}
        actions={actions.length ? actions : undefined}
      />
      <FeatureOffNotice feature={BRANCH_CONTACT_FEATURE} />
      <FeatureOffNotice feature={BRANCH_RECORDS_FEATURE} />
      <FeatureOffNotice feature={BRANCH_FILTERS_FEATURE} />

      <DataTable
        caption="Branches"
        rows={items}
        getRowId={(b) => b.id}
        rowLink={(b) => ({ href: branchAdminPath(b.id), label: `Open ${b.name}` })}
        columns={[
          {
            id: "branch",
            header: "Branch",
            primary: true,
            cell: (b) => (
              <div className="min-w-0" data-testid="branch-row">
                <p className="font-medium text-foreground">
                  {b.name}
                  {b.isMain ? <span className="font-normal text-muted-foreground"> (main office)</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {b.code}
                  {b.city ? ` · ${b.city}` : ""}
                </p>
              </div>
            ),
          },
          { id: "address", header: "Address", hideOnMobile: true, cell: (b) => <span className="line-clamp-2 text-sm">{b.address}</span> },
          {
            id: "staff",
            header: "Staff",
            cell: (b) =>
              b.members.length ? (
                <span className="text-sm">{b.members.map((m) => m.name).join(", ")}</span>
              ) : (
                <span className="text-sm text-muted-foreground">No staff yet</span>
              ),
          },
          { id: "contact", header: "Contact page", hideOnMobile: true, cell: (b) => (b.showOnContact && b.status === "active" ? "Shown" : "Not shown") },
          {
            id: "status",
            header: "Status",
            cell: (b) => (
              <StatusBadge tone={BRANCH_STATUS_TONES[b.status]} size="sm">
                {BRANCH_STATUS_LABELS[b.status]}
              </StatusBadge>
            ),
          },
        ]}
        empty={
          <EmptyState
            icon={<MapPinned />}
            title="No branches yet"
            description="Add each office with its real address and numbers. Until then, dates, queues and CVs simply have no branch and the contact page shows the main contact details."
            primaryAction={canEdit ? { label: "New branch", href: `${BRANCHES_PATH}/new` } : undefined}
          />
        }
      />

      {items.length && unassigned.length ? (
        <p className="text-sm text-muted-foreground" data-testid="branch-unassigned">
          Not in a branch yet ({unassigned.length}): {unassigned.map((s) => s.label).join(", ")}. Open a branch to add them.
        </p>
      ) : null}

      <SettingsGroupCard
        group="Branches"
        title="Branch settings"
        description="The heading of the branch list on the contact page, and the period the branch summary shows first."
        keys={[...BRANCH_SETTING_KEYS]}
        states={settingStates}
        canEdit={staffCan(ctx, "settings.manage")}
        currencies={[]}
        countries={[]}
      />
    </div>
  );
}
