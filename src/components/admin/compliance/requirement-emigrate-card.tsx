import { ExternalLink, Stamp } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { Callout } from "@/components/shared/callout";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { removeEmigratePermissionAction } from "@/modules/compliance/actions";
import { EMIGRATE_FEATURE, EMIGRATE_MANAGE, EMIGRATE_PERMISSIONS_PATH, EMIGRATE_VIEW } from "@/modules/compliance/labels";
import { getRequirementEmigratePanel, type EmigratePermissionView } from "@/modules/compliance/queries";
import { clearedLabel } from "@/modules/compliance/rules";
import { guideSources } from "@/modules/country-guides/i18n";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

import { EmigratePermissionForm } from "./emigrate-permission-form";
import { PermissionDates, PermissionReference, PermissionScan, PermissionStatus } from "./permission-cells";

/**
 * eMigrate demand / permission of one requirement, as recorded, with the workers cleared so far (counted from the
 * medical and visa tracker and mobilisation, never typed). Staff only: requirements.view sees it, requirements.manage
 * adds, edits and removes. Renders nothing while ops.emigrate_permissions is off.
 */
export async function RequirementEmigrateCard({ ctx, requirement }: { ctx: StaffContext; requirement: { id: string } }) {
  if (!staffCan(ctx, EMIGRATE_VIEW) || !(await featureOn(EMIGRATE_FEATURE))) return null;
  const [panel, papersOn] = await Promise.all([getRequirementEmigratePanel(ctx, requirement.id), featureOn("ops.employer_papers")]);
  const canManage = staffCan(ctx, EMIGRATE_MANAGE);
  const paperOptions = papersOn ? panel.paperOptions : null;
  const { cleared } = panel;
  const emigrate = guideSources().emigrate;

  const columns: DataTableColumn<EmigratePermissionView>[] = [
    { id: "reference", header: "Demand and permission", primary: true, cell: (p) => <PermissionReference p={p} /> },
    { id: "status", header: "Status", cell: (p) => <PermissionStatus p={p} /> },
    { id: "dates", header: "Dates", cell: (p) => <PermissionDates p={p} /> },
    { id: "workers", header: "Workers approved", align: "right", cell: (p) => (p.approvedWorkers != null ? p.approvedWorkers.toLocaleString("en-IN") : "Not recorded") },
    { id: "scan", header: "Scan", cell: (p) => <PermissionScan p={p} /> },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      mobileLabel: "Actions",
      align: "right",
      cell: (p) => (
        <div className="flex flex-wrap justify-end gap-2">
          <ActionDialog
            title={`Edit demand ${p.demandReference}`}
            size="lg"
            trigger={
              <Button size="sm" variant="ghost">
                Edit<span className="sr-only"> demand {p.demandReference}</span>
              </Button>
            }
          >
            <EmigratePermissionForm requirementId={requirement.id} permission={p} paperOptions={paperOptions} />
          </ActionDialog>
          <ActionButton
            action={removeEmigratePermissionAction.bind(null, { id: p.id })}
            variant="ghost"
            confirm={{ title: "Remove this permission?", description: "Use this for a permission recorded by mistake. Its scan stops opening. The change stays in the audit log.", confirmLabel: "Remove permission", destructive: true }}
          >
            Remove<span className="sr-only"> demand {p.demandReference}</span>
          </ActionButton>
        </div>
      ),
    },
  ];

  return (
    <SectionCard
      title={`eMigrate permissions (${panel.permissions.length})`}
      description={`The eMigrate demand and permission for this requirement, as recorded. Workers cleared so far: ${clearedLabel(cleared)}. Ending soon = within ${panel.warningDays} days (Settings, Compliance).`}
      action={
        canManage ? (
          <ActionDialog
            title="Add an eMigrate permission"
            size="lg"
            trigger={
              <Button size="sm" variant="outline" data-testid="emigrate-permission-add">
                Add permission
              </Button>
            }
          >
            <EmigratePermissionForm requirementId={requirement.id} paperOptions={paperOptions} />
          </ActionDialog>
        ) : undefined
      }
      footer={
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <a href={emigrate.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4">
            {emigrate.label}
            <ExternalLink aria-hidden="true" className="size-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <Link href={EMIGRATE_PERMISSIONS_PATH} className="font-medium text-foreground underline underline-offset-4">
            All eMigrate permissions
          </Link>
        </p>
      }
    >
      <div className="space-y-4">
        {cleared.over ? (
          <Callout tone="warning" title="More workers cleared than approved">
            {cleared.cleared} workers are cleared but the approved permissions still valid allow {cleared.approved}. Check the permissions on eMigrate.
          </Callout>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Cleared = CVs on this requirement&apos;s employer shortlists with emigration granted in the medical and visa tracker, plus placements on its jobs with emigration
          clearance granted.
        </p>
        <DataTable
          caption="eMigrate permissions of this requirement"
          rows={panel.permissions}
          getRowId={(p) => p.id}
          bordered={false}
          columns={columns}
          hiddenColumns={canManage ? undefined : ["actions"]}
          empty={
            <EmptyState
              icon={<Stamp />}
              size="sm"
              variant="plain"
              title="No permission recorded"
              description={canManage ? "Add the demand reference when you apply on eMigrate, then the permission number, validity and workers approved." : "Staff who manage requirements add them here."}
            />
          }
        />
      </div>
    </SectionCard>
  );
}
