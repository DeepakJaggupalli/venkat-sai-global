import { MapPinned } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { SectionCard } from "@/components/shared/section-card";
import type { BranchRecordKind } from "@/db/schema/branches";
import { logger } from "@/lib/logger";
import { branchVenueAction, setRecordBranchAction } from "@/modules/branches/actions";
import { BRANCH_RECORD_LABELS, BRANCH_RECORD_PERMISSIONS, BRANCH_RECORDS_FEATURE, BRANCHES_PATH, BRANCHES_VIEW, branchLabel } from "@/modules/branches/labels";
import { activeBranchOptions, branchForRecord } from "@/modules/branches/queries";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * "Branch" card on a test or training date, a token queue and a CV (ops.branch_records). Shows the record's branch;
 * staff with the record's own permission change it, and on a date or queue may use the branch address as the venue
 * (an explicit button, never done silently). Renders nothing while the switch is off, when the record is missing, or
 * when loading fails (the page around it keeps working; the error name is logged).
 */
export async function RecordBranchCard({ ctx, kind, recordId }: { ctx: StaffContext; kind: BranchRecordKind; recordId: string }) {
  if (!(await enabledFeatures()).has(BRANCH_RECORDS_FEATURE)) return null;
  let loaded: [Awaited<ReturnType<typeof branchForRecord>>, Awaited<ReturnType<typeof activeBranchOptions>>];
  try {
    loaded = await Promise.all([branchForRecord(kind, recordId), activeBranchOptions()]);
  } catch (error) {
    logger.error("Record branch card could not load", { kind, error: error instanceof Error ? error.name : "unknown" });
    return null;
  }
  const [record, options] = loaded;
  if (!record) return null;
  const { branch } = record;
  const canEdit = staffCan(ctx, BRANCH_RECORD_PERMISSIONS[kind]);
  const what = BRANCH_RECORD_LABELS[kind];

  if (!branch && !options.length) {
    return (
      <SectionCard title="Branch" icon={<MapPinned aria-hidden="true" />}>
        <p className="text-sm text-muted-foreground">
          No branches have been added yet.{" "}
          {staffCan(ctx, BRANCHES_VIEW) ? (
            <Link href={BRANCHES_PATH} className="font-medium text-foreground underline underline-offset-4">
              Add our offices on Branches
            </Link>
          ) : (
            "An administrator adds our offices on Branches."
          )}
        </p>
      </SectionCard>
    );
  }

  // A closed branch already on the record stays selectable so the form shows it; a new choice must be active.
  const choices = branch && branch.status !== "active" ? [{ value: branch.id, label: branchLabel(branch), description: branch.address }, ...options] : options;
  const venueKind = kind === "cv_submission" ? null : kind;
  const showVenueButton = canEdit && venueKind !== null && branch?.status === "active" && record.venue !== branch.address;

  return (
    <SectionCard title="Branch" description={`The office that runs this ${what}.`} icon={<MapPinned aria-hidden="true" />}>
      <div className="space-y-4" data-testid="record-branch-card">
        <p className="text-sm text-foreground">
          <span className="text-muted-foreground">Branch: </span>
          <span className="font-medium">{branch ? branchLabel(branch) : "Not set"}</span>
        </p>
        {canEdit ? (
          <ActionForm
            action={setRecordBranchAction}
            fields={[{ name: "branchId", label: "Change the branch", kind: "select", options: choices, allowClear: true, placeholder: "Not set", defaultValue: branch?.id ?? null }]}
            hidden={{ kind, id: recordId }}
            submitLabel="Save branch"
            submitVariant="outline"
          />
        ) : null}
        {showVenueButton && venueKind && branch ? (
          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">
              Venue now: <span className="text-foreground">{record.venue}</span>
            </p>
            {record.editableVenue ? (
              <ActionButton
                action={branchVenueAction.bind(null, { kind: venueKind, id: recordId })}
                confirm={{ title: "Use the branch address as the venue?", description: `The venue becomes: ${branch.address}`, confirmLabel: "Use this address" }}
                testId="branch-venue"
              >
                Use this branch&apos;s address as the venue
              </ActionButton>
            ) : (
              <p className="text-xs text-muted-foreground">
                {venueKind === "booking_slot" ? "People have booked this date, or it is over, so change the venue with Edit and tell them." : "This queue is closed, so its venue stays as it was."}
              </p>
            )}
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
