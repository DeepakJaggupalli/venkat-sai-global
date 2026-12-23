import { HeartPulse, Pencil } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { PDOT_STATUSES } from "@/db/schema/worker-welfare";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";
import { TRAVEL_EMIGRATION_LABELS } from "@/modules/travel-steps/rules";
import { saveCvWelfareAction } from "@/modules/worker-welfare/actions";
import { PDOT_STATUS_LABELS, PDOT_STATUS_TONE } from "@/modules/worker-welfare/labels";
import { getCvWelfareCard, type CvWelfareCardData } from "@/modules/worker-welfare/queries";
import { isWelfareCvStatus, policyState, WELFARE_FEATURE, WELFARE_PATH, WELFARE_PERMISSION } from "@/modules/worker-welfare/rules";

import { OfficialPolicyLinks, PolicyStateBadge, policyFields, policyItems, WELFARE_LINK } from "./policy-parts";

/**
 * "Insurance and PDOT" on the Command Centre CV page (Selected to Departed, or any CV that already has a row): the
 * policy as typed from the paper (PBBY or another), the insurer's helpline, the cover dates with a warning before the
 * end, PDOT (Pre-Departure Orientation Training) attendance and the emigration step from the medical and visa
 * tracker. The policy copy itself goes to the CV documents below. Nothing while the switch is off, without
 * recruitment.mobilisation and candidates.view, or if loading fails. Editing needs candidates.manage too.
 */
export async function CvWelfareCard({ cvSubmissionId, status }: { cvSubmissionId: string; status: CvSubmissionStatus }) {
  // Received and Contacted never have a row (rows start at Selected); the query decides for the other stages.
  if (status === "received" || status === "contacted") return null;
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, WELFARE_PERMISSION) || !staffCan(ctx, "candidates.view")) return null;
  let data: CvWelfareCardData | null;
  try {
    if (await featureOff(WELFARE_FEATURE)) return null;
    data = await getCvWelfareCard(ctx, cvSubmissionId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV insurance and PDOT card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data) return null;

  const { cv, row } = data;
  const canEdit = staffCan(ctx, "candidates.manage") && (row !== null || isWelfareCvStatus(cv.status));
  const state = policyState(row, data.today, data.warningDays);

  const fields: AdminFieldSpec[] = [
    ...policyFields(row),
    {
      name: "pdotStatus",
      label: "PDOT (Pre-Departure Orientation Training)",
      kind: "select",
      optional: true,
      allowClear: true,
      options: PDOT_STATUSES.map((value) => ({ value, label: PDOT_STATUS_LABELS[value] })),
      defaultValue: row?.pdotStatus ?? null,
    },
    { name: "pdotOn", label: "PDOT date", kind: "date", optional: true, defaultValue: row?.pdotOn ?? "" },
    { name: "pdotCentre", label: "PDOT centre", optional: true, defaultValue: row?.pdotCentre ?? "", wide: true, placeholder: "Where the training is held" },
  ];

  return (
    <div data-testid="cv-welfare">
      <SectionCard
        title="Insurance and PDOT"
        icon={<HeartPulse aria-hidden="true" />}
        description="The worker's insurance policy and PDOT attendance. Upload the policy copy in the documents below. The worker sees the insurer, helpline and dates in the People Portal, with the policy number masked."
        action={<PolicyStateBadge state={state} />}
      >
        <div className="space-y-4 text-sm">
          {row ? (
            <KeyValueList
              columns={2}
              items={[
                ...policyItems(row, data.today),
                {
                  label: "PDOT",
                  value: row.pdotStatus ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <StatusBadge tone={PDOT_STATUS_TONE[row.pdotStatus]} size="sm">
                        {PDOT_STATUS_LABELS[row.pdotStatus]}
                      </StatusBadge>
                      {row.pdotOn ? <DateText value={row.pdotOn} dateOnly /> : null}
                      {row.pdotCentre ? <span>{row.pdotCentre}</span> : null}
                    </span>
                  ) : null,
                },
              ]}
            />
          ) : (
            <p className="text-muted-foreground">Nothing recorded yet. Add the policy once it is bought, and the PDOT date once it is booked.</p>
          )}
          {data.emigrationStatus ? (
            <p>
              <span className="font-medium">Emigration clearance (medical and visa card):</span> {TRAVEL_EMIGRATION_LABELS[data.emigrationStatus]}
            </p>
          ) : null}
          <OfficialPolicyLinks />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">
              {row ? (
                <>
                  Last saved <DateText value={row.updatedAt} mode="datetime" />
                  {row.updatedByName ? ` by ${row.updatedByName}` : ""}.{" "}
                </>
              ) : null}
              <Link href={WELFARE_PATH} className={WELFARE_LINK}>
                Insurance and PDOT list
              </Link>
            </p>
            {canEdit ? (
              <ActionDialog
                title={`Insurance and PDOT: CV ${cv.code}`}
                description="Type the details exactly as on the policy. Blank fields are cleared."
                size="lg"
                trigger={
                  <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" data-testid="cv-welfare-edit">
                    <Pencil aria-hidden="true" />
                    {row ? "Edit" : "Add insurance or PDOT"}
                  </Button>
                }
              >
                <ActionForm action={saveCvWelfareAction} hidden={{ cvSubmissionId: cv.id }} submitLabel="Save" columns={2} fields={fields} testId="cv-welfare-form" />
              </ActionDialog>
            ) : null}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
