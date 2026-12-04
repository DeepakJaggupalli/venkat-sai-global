import { ShieldAlert } from "lucide-react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { addFlagAction } from "@/modules/employer-watch/actions";
import { getEmployerWatch } from "@/modules/employer-watch/queries";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

import { flagFields } from "./flag-fields";
import { FlagItem } from "./flag-item";
import { WatchHistory } from "./watch-history";

/**
 * "Watch list" card on an employer's page (#employer-watch): active flags with their facts and allowances, Add
 * (candidates.manage or orgs.manage; Do not send needs orgs.manage), Clear and Remove (orgs.manage), the history and the
 * workers already with the employer. Nothing for non-employers or while the switch is off.
 */
export async function EmployerWatchCard({ organizationId }: { organizationId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "orgs.view") || !(await featureOn("ops.employer_watch"))) return null;
  const view = await getEmployerWatch(ctx, organizationId);
  if (!view) return null;
  const canManage = staffCan(ctx, "orgs.manage");
  const canAdd = canManage || staffCan(ctx, "candidates.manage");
  const canOpenCv = staffCan(ctx, "candidates.view");

  return (
    <SectionCard
      id="employer-watch"
      title="Watch list"
      description="Internal only: employers, partners and workers never see it. Watch warns staff; Do not send also blocks the steps that move workers forward."
      icon={<ShieldAlert />}
      action={
        canAdd ? (
          <ActionDialog
            title="Add to the watch list"
            description={`What staff should know before sending workers to ${view.organization.name}.`}
            trigger={
              <Button size="sm" variant="outline" data-testid="add-watch-flag">
                Add to watch list
              </Button>
            }
          >
            <ActionForm action={addFlagAction} hidden={{ organizationId: view.organization.id }} fields={flagFields({ permissions: ctx.permissions })} submitLabel="Add to watch list" resetOnSuccess />
          </ActionDialog>
        ) : undefined
      }
    >
      {view.active.length ? (
        <ul className="divide-y divide-border" data-testid="watch-flags">
          {view.active.map((f) => (
            <FlagItem key={f.id} flag={f} organizationId={view.organization.id} canManage={canManage} canOpenCv={canOpenCv} />
          ))}
        </ul>
      ) : (
        <EmptyState size="sm" variant="plain" title="Not on the watch list" description="Add a flag when a worker or a staff member reports a problem with this employer." />
      )}
      <WatchHistory cleared={view.cleared} workers={view.workers} canOpenCv={canOpenCv} />
    </SectionCard>
  );
}
