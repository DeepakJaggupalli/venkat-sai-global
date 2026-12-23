import { HeartPulse, Pencil } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import type { EmigrationCheckStatus } from "@/db/schema/candidates";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";
import { saveMobilisationWelfareAction } from "@/modules/worker-welfare/actions";
import { getMobilisationWelfareCard, type MobilisationWelfareCardData } from "@/modules/worker-welfare/queries";
import { policyState, WELFARE_FEATURE, WELFARE_PATH, WELFARE_PERMISSION } from "@/modules/worker-welfare/rules";

import { OfficialPolicyLinks, PolicyStateBadge, policyFields, policyItems, WELFARE_LINK } from "./policy-parts";

const EMIGRATION_CHECK_LABELS: Record<EmigrationCheckStatus, string> = {
  ecr: "ECR passport (Emigration Check Required)",
  ecnr: "ECNR passport",
  not_applicable: "Not an Indian passport",
};

/**
 * "Insurance" on the Command Centre mobilisation page: the policy as typed from the paper (PBBY or another), the
 * insurer's helpline and the cover dates with a warning before the end. The passport category comes from the
 * candidate profile and PDOT from this record's PDOT card (read only here, never stored twice). The policy copy goes
 * to the checklist (category insurance). Nothing while the switch is off, without recruitment.mobilisation, or if
 * loading fails.
 */
export async function MobilisationWelfareCard({ mobilisationId }: { mobilisationId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, WELFARE_PERMISSION)) return null;
  let data: MobilisationWelfareCardData | null;
  try {
    if (await featureOff(WELFARE_FEATURE)) return null;
    data = await getMobilisationWelfareCard(ctx, mobilisationId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Mobilisation insurance card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data) return null;

  const { mobilisation: m, row } = data;
  const state = policyState(row, data.today, data.warningDays);

  return (
    <div data-testid="mobilisation-welfare">
      <SectionCard
        title="Insurance"
        icon={<HeartPulse aria-hidden="true" />}
        description="The worker's insurance policy as printed. Add the policy copy as a checklist item (category Insurance). The worker sees the insurer, helpline and dates, with the policy number masked."
        action={<PolicyStateBadge state={state} />}
      >
        <div className="space-y-4 text-sm">
          <KeyValueList
            columns={2}
            items={[
              ...(row ? policyItems(row, data.today) : []),
              { label: "Passport category (candidate profile)", value: data.emigrationCheck ? EMIGRATION_CHECK_LABELS[data.emigrationCheck] : "Not recorded" },
              {
                label: "PDOT (from the PDOT card)",
                value: m.pdosCompleted ? (
                  <span>
                    Completed{m.pdosCompletedOn ? " on " : ""}
                    {m.pdosCompletedOn ? <DateText value={m.pdosCompletedOn} dateOnly /> : null}
                  </span>
                ) : (
                  "Not completed"
                ),
              },
            ]}
          />
          {!row ? <p className="text-muted-foreground">No policy recorded yet.</p> : null}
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
            <ActionDialog
              title={`Insurance: ${m.code}`}
              description="Type the details exactly as on the policy. Blank fields are cleared."
              size="lg"
              trigger={
                <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" data-testid="mobilisation-welfare-edit">
                  <Pencil aria-hidden="true" />
                  {row ? "Edit" : "Add insurance"}
                </Button>
              }
            >
              <ActionForm action={saveMobilisationWelfareAction} hidden={{ mobilisationId: m.id }} submitLabel="Save" columns={2} fields={policyFields(row)} testId="mobilisation-welfare-form" />
            </ActionDialog>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
