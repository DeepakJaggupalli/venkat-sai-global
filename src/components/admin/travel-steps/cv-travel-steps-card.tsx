import { ArrowRight, Pencil, Stethoscope } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { MaskedValue } from "@/components/shared/masked-value";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { CV_SUBMISSION_STATUS_LABELS } from "@/modules/operations/cv-submission-schemas";
import { featureOff } from "@/modules/settings/feature-gate";
import { moveCvForStepAction, revealVisaNumberAction, saveTravelStepsAction } from "@/modules/travel-steps/actions";
import { getCvTravelStepsCard, type CvTravelStepsCardData } from "@/modules/travel-steps/queries";
import {
  isTrackedCvStatus,
  MEDICAL_VISA_FEATURE,
  MEDICAL_VISA_PATH,
  TRAVEL_EMIGRATION_LABELS,
  TRAVEL_EMIGRATION_VALUES,
  TRAVEL_MEDICAL_LABELS,
  TRAVEL_MEDICAL_VALUES,
  TRAVEL_STAMPING_LABELS,
  TRAVEL_STAMPING_VALUES,
  TRAVEL_STEP_DEFAULTS,
  TRAVEL_STEP_LABELS,
  TRAVEL_STEPS_PERMISSION,
  TRAVEL_TICKET_LABELS,
  TRAVEL_TICKET_VALUES,
  TRAVEL_VISA_LABELS,
  TRAVEL_VISA_VALUES,
} from "@/modules/travel-steps/rules";

import { TravelStepBadges } from "./step-badges";

const LINK = "font-medium text-navy underline underline-offset-4";

function options<T extends string>(values: readonly T[], labels: Record<T, string>) {
  return values.map((value) => ({ value, label: labels[value] }));
}

/** "Fit · 12 Dec 2026": the status, then whichever details are set. */
function line(parts: ReactNode[]): ReactNode {
  const shown = parts.filter((p) => p !== null && p !== undefined && p !== "");
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {shown.map((p, i) => (
        <span key={i} className="inline-flex items-center gap-2">
          {i > 0 ? <span aria-hidden="true" className="text-muted-foreground">·</span> : null}
          {p}
        </span>
      ))}
    </span>
  );
}

function dated(label: string, iso: string | null): ReactNode {
  return iso ? (
    <span>
      {label} <DateText value={iso} dateOnly />
    </span>
  ) : null;
}

/**
 * "Medical and visa" on the Command Centre CV page (Selected to Departed, or any CV that already has steps): the
 * current step with Blocked / Stuck warnings, each step's status and dates, the visa number masked (logged reveal
 * with candidates.view_documents), internal notes, who saved last, the suggested CV stage move (candidates.manage,
 * never automatic) and the edit form (recruitment.mobilisation). Nothing while the switch is off, without
 * candidates.view, or if loading fails.
 */
export async function CvTravelStepsCard({ cvSubmissionId, status }: { cvSubmissionId: string; status: CvSubmissionStatus }) {
  // Received, Contacted and Trade test never have steps unless the CV moved back; the query decides for the others.
  if (status === "received" || status === "contacted") return null;
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.view")) return null;
  let data: CvTravelStepsCardData | null;
  try {
    if (await featureOff(MEDICAL_VISA_FEATURE)) return null;
    data = await getCvTravelStepsCard(ctx, cvSubmissionId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV medical and visa card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data) return null;

  const { row, cv } = data;
  const canEdit = staffCan(ctx, TRAVEL_STEPS_PERMISSION) && isTrackedCvStatus(cv.status);
  const canMove = staffCan(ctx, "candidates.manage");
  const canReveal = staffCan(ctx, "candidates.view_documents");
  const canOpenBoard = staffCan(ctx, TRAVEL_STEPS_PERMISSION);
  const s = row ?? TRAVEL_STEP_DEFAULTS;

  const visaNumber = row?.visaNumberLast4 ? (
    canReveal ? (
      <MaskedValue masked={`•••• ${row.visaNumberLast4}`} label="visa number" onReveal={revealVisaNumberAction.bind(null, { cvSubmissionId: cv.id })} />
    ) : (
      <span className="font-mono">{`Ending ${row.visaNumberLast4}`}</span>
    )
  ) : null;

  const fields: AdminFieldSpec[] = [
    { name: "medicalStatus", label: "Medical", kind: "select", required: true, options: options(TRAVEL_MEDICAL_VALUES, TRAVEL_MEDICAL_LABELS), defaultValue: s.medicalStatus },
    { name: "medicalCentre", label: "GCC-approved medical centre", optional: true, defaultValue: row?.medicalCentre ?? "", placeholder: "Name of the centre" },
    { name: "medicalAppointmentOn", label: "Medical appointment", kind: "date", optional: true, defaultValue: row?.medicalAppointmentOn ?? "" },
    { name: "medicalResultOn", label: "Medical result on", kind: "date", optional: true, defaultValue: row?.medicalResultOn ?? "" },
    { name: "visaStatus", label: "Visa", kind: "select", required: true, options: options(TRAVEL_VISA_VALUES, TRAVEL_VISA_LABELS), defaultValue: s.visaStatus },
    {
      name: "visaNumber",
      label: row?.visaNumberLast4 ? `Visa number (saved, ending ${row.visaNumberLast4})` : "Visa number",
      optional: true,
      defaultValue: "",
      hint: row?.visaNumberLast4 ? "Leave blank to keep the saved number. Stored encrypted." : "Stored encrypted; only the last 4 characters are shown.",
    },
    { name: "visaAppliedOn", label: "Visa applied on", kind: "date", optional: true, defaultValue: row?.visaAppliedOn ?? "" },
    { name: "visaDecidedOn", label: "Visa approved or rejected on", kind: "date", optional: true, defaultValue: row?.visaDecidedOn ?? "" },
    ...(row?.visaNumberLast4 ? [{ name: "removeVisaNumber", label: "Remove the saved visa number", kind: "checkbox" as const, defaultValue: false, wide: true }] : []),
    { name: "stampingStatus", label: "Visa stamping", kind: "select", required: true, options: options(TRAVEL_STAMPING_VALUES, TRAVEL_STAMPING_LABELS), defaultValue: s.stampingStatus },
    { name: "stampingSubmittedOn", label: "Passport submitted on", kind: "date", optional: true, defaultValue: row?.stampingSubmittedOn ?? "" },
    { name: "stampedOn", label: "Stamped on", kind: "date", optional: true, defaultValue: row?.stampedOn ?? "" },
    {
      name: "emigrationStatus",
      label: "Emigration clearance (eMigrate)",
      kind: "select",
      required: true,
      options: options(TRAVEL_EMIGRATION_VALUES, TRAVEL_EMIGRATION_LABELS),
      defaultValue: s.emigrationStatus,
      hint: "Needed for ECR passport holders going to ECR countries. When unsure, check on eMigrate.",
    },
    { name: "emigrationReference", label: "eMigrate reference", optional: true, defaultValue: row?.emigrationReference ?? "" },
    { name: "emigrationClearedOn", label: "Clearance granted on", kind: "date", optional: true, defaultValue: row?.emigrationClearedOn ?? "" },
    { name: "ticketStatus", label: "Ticket", kind: "select", required: true, options: options(TRAVEL_TICKET_VALUES, TRAVEL_TICKET_LABELS), defaultValue: s.ticketStatus },
    { name: "travelOn", label: "Travel date", kind: "date", optional: true, defaultValue: row?.travelOn ?? "" },
    { name: "flightDetails", label: "Flight details (staff only)", kind: "textarea", optional: true, rows: 2, defaultValue: row?.flightDetails ?? "", wide: true },
    {
      name: "notes",
      label: "Notes (staff only)",
      kind: "textarea",
      optional: true,
      rows: 3,
      defaultValue: row?.notes ?? "",
      wide: true,
      hint: "Never shown to the worker. Write the medical result only, never a diagnosis.",
    },
  ];

  return (
    <div data-testid="cv-travel-steps">
      <SectionCard
        title="Medical and visa"
        icon={<Stethoscope aria-hidden="true" />}
        description="Steps between selection and travel. The worker sees the current step and its dates in the People Portal, never the notes, visa number, eMigrate reference or flight details."
        action={<TravelStepBadges step={data.step} block={data.block} stuck={data.stuck} daysOnStep={data.daysOnStep} />}
      >
        <div className="space-y-4 text-sm">
          {data.block ? (
            <Callout tone="danger" title="Blocked">
              {data.block === "medical_unfit" ? "The medical result is unfit." : "The visa was rejected."} The CV stage is not changed automatically: agree the next step with the employer, then change the stage yourself.
            </Callout>
          ) : null}
          {data.stuck ? (
            <Callout tone="warning" title={`No change for ${data.daysOnStep} days`}>
              {`The ${TRAVEL_STEP_LABELS[data.step].toLowerCase()} step has not moved for more than ${data.stuckDays} days (Settings, Recruitment).`}
            </Callout>
          ) : null}
          {data.suggestion && canMove ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-subtle p-3" data-testid="travel-steps-suggestion">
              <p className="text-foreground">{`The steps are at ${TRAVEL_STEP_LABELS[data.step].toLowerCase()}, the CV stage is ${CV_SUBMISSION_STATUS_LABELS[cv.status]}.`}</p>
              <ActionButton
                action={moveCvForStepAction.bind(null, { cvSubmissionId: cv.id, status: data.suggestion })}
                icon={<ArrowRight aria-hidden="true" />}
                confirm={{ title: `Move CV ${cv.code} to ${CV_SUBMISSION_STATUS_LABELS[data.suggestion]}?`, description: "The stage is shown to the worker on the status page and kept in the stage history.", confirmLabel: "Move" }}
                testId="travel-steps-move"
              >
                {`Move CV to ${CV_SUBMISSION_STATUS_LABELS[data.suggestion]}`}
              </ActionButton>
            </div>
          ) : null}

          {row ? (
            <KeyValueList
              columns={2}
              items={[
                { label: "Medical", value: line([TRAVEL_MEDICAL_LABELS[row.medicalStatus], row.medicalCentre, dated("Appointment", row.medicalAppointmentOn), dated("Result", row.medicalResultOn)]) },
                { label: "Visa", value: line([TRAVEL_VISA_LABELS[row.visaStatus], dated("Applied", row.visaAppliedOn), dated("Decided", row.visaDecidedOn), visaNumber]) },
                { label: "Visa stamping", value: line([TRAVEL_STAMPING_LABELS[row.stampingStatus], dated("Submitted", row.stampingSubmittedOn), dated("Stamped", row.stampedOn)]) },
                { label: "Emigration clearance", value: line([TRAVEL_EMIGRATION_LABELS[row.emigrationStatus], row.emigrationReference ? `Ref. ${row.emigrationReference}` : null, dated("Granted", row.emigrationClearedOn)]) },
                { label: "Ticket", value: line([TRAVEL_TICKET_LABELS[row.ticketStatus], dated("Travel", row.travelOn)]) },
                ...(row.flightDetails ? [{ label: "Flight (staff only)", value: <span className="whitespace-pre-line">{row.flightDetails}</span> }] : []),
                ...(row.notes ? [{ label: "Notes (staff only)", value: <span className="whitespace-pre-line">{row.notes}</span> }] : []),
              ]}
            />
          ) : (
            <p className="text-muted-foreground">No steps saved yet. Start with the medical appointment once the worker is selected.</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">
              {row ? (
                <>
                  Last saved <DateText value={row.updatedAt} mode="datetime" />
                  {row.updatedByName ? ` by ${row.updatedByName}` : ""}.{" "}
                </>
              ) : null}
              {canOpenBoard ? (
                <Link href={MEDICAL_VISA_PATH} className={LINK}>
                  Medical and visa board
                </Link>
              ) : null}
            </p>
            {canEdit ? (
              <ActionDialog
                title={`Medical and visa: CV ${cv.code}`}
                description="Save each step as it happens. The current step is worked out from the statuses."
                size="lg"
                trigger={
                  <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" data-testid="travel-steps-edit">
                    <Pencil aria-hidden="true" />
                    {row ? "Edit steps" : "Start tracking"}
                  </Button>
                }
              >
                <ActionForm action={saveTravelStepsAction} hidden={{ cvSubmissionId: cv.id }} submitLabel="Save steps" columns={2} fields={fields} testId="travel-steps-form" />
              </ActionDialog>
            ) : null}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
