import { AlertTriangle, CheckCircle2, Circle, CircleDot, Route } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { Callout } from "@/components/shared/callout";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { getT, type TFunction } from "@/i18n/server";
import { logger } from "@/lib/logger";
import { cn } from "@/lib/utils";
import { featureOff } from "@/modules/settings/feature-gate";
import { getWorkerTravelSteps, type WorkerTravelStep } from "@/modules/travel-steps/queries";
import { MEDICAL_VISA_FEATURE, TRAVEL_WORK_STEPS } from "@/modules/travel-steps/rules";

type StepState = "done" | "current" | "upcoming";

const ICONS = { done: CheckCircle2, current: CircleDot, upcoming: Circle } as const;

/**
 * One website CV's travel steps for the worker (People Portal, en/hi/te): each step done / now / later, what the
 * current step means, the medical appointment, the medical centre and the travel date. Never the staff notes, visa
 * number, eMigrate reference or flight details (the query does not load them). An unfit medical or a rejected visa
 * shows only "there is a problem, our office will call you".
 */
export function WorkerStepCard({ code, steps, t, formatIsoDate, formatDay }: { code: string; steps: WorkerTravelStep; t: TFunction; formatIsoDate: (iso: string) => string; formatDay: (d: Date) => string }) {
  const stateOf = (step: (typeof TRAVEL_WORK_STEPS)[number]): StepState => (steps.done[step] ? "done" : step === steps.step ? "current" : "upcoming");
  const showAppointment = steps.medicalAppointmentOn && !steps.done.medical;
  return (
    <div data-testid={`travel-steps-${code}`}>
      <SectionCard
        icon={<Route aria-hidden="true" />}
        title={t("card.title", { code })}
        description={t("card.description")}
        action={
          steps.block ? (
            <StatusBadge tone="danger" size="sm" dot={false} icon={<AlertTriangle aria-hidden="true" className="size-3" />}>
              {t(`step.${steps.step === "ready" ? "ticket" : steps.step}`)}
            </StatusBadge>
          ) : (
            <StatusBadge tone={steps.step === "ready" ? "success" : "brand"} size="sm">
              {steps.step === "ready" ? t("state.done") : t(`step.${steps.step}`)}
            </StatusBadge>
          )
        }
      >
        <div className="space-y-4 text-sm">
          <ol className="grid gap-2 sm:grid-cols-5" aria-label={t("card.stepsLabel", { code })}>
            {TRAVEL_WORK_STEPS.map((step) => {
              const state = stateOf(step);
              const Icon = ICONS[state];
              return (
                <li
                  key={step}
                  aria-current={state === "current" ? "step" : undefined}
                  className={cn("flex items-start gap-2 rounded-lg border p-3", state === "current" ? "border-teal bg-teal-soft" : "border-border")}
                >
                  <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", state === "done" ? "text-success-strong" : state === "current" ? "text-teal-strong" : "text-muted-foreground")} />
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">{t(`step.${step}`)}</span>
                    <span className="block text-xs text-muted-foreground">{t(`state.${state}`)}</span>
                  </span>
                </li>
              );
            })}
          </ol>

          {steps.block ? (
            <Callout tone="warning">
              <span data-testid="travel-steps-blocked">{t("blocked")}</span>
            </Callout>
          ) : (
            <p className="text-foreground">
              <span className="font-semibold">{t("now.label")}</span> {t(`now.${steps.step}`)}
            </p>
          )}
          {!steps.block && steps.step === "medical" && steps.medicalStatus === "repeat" ? <p className="text-foreground">{t("medical.repeat")}</p> : null}

          {showAppointment || (steps.medicalCentre && !steps.done.medical) || steps.travelOn ? (
            <ul className="space-y-1 text-foreground">
              {showAppointment ? <li>{t("medical.appointment", { date: formatIsoDate(steps.medicalAppointmentOn!) })}</li> : null}
              {steps.medicalCentre && !steps.done.medical ? <li>{t("medical.centre", { centre: steps.medicalCentre })}</li> : null}
              {steps.travelOn ? <li className="font-medium">{t("travel.date", { date: formatIsoDate(steps.travelOn) })}</li> : null}
            </ul>
          ) : null}

          <p className="text-xs text-muted-foreground">{t("updated", { date: formatDay(steps.updatedAt) })}</p>
          <p className="text-xs text-muted-foreground">{t("neverPay")}</p>
        </div>
      </SectionCard>
    </div>
  );
}

/**
 * The step cards for the worker's travelling CVs on /talent/travel. `cvs` MUST come from getTravelOverview (already
 * scoped to the worker by the verified phone). Nothing while the switch is off, for CVs without saved steps, or if
 * loading fails (the rest of the page still shows).
 */
export async function WorkerTravelSteps({ cvs, formatIsoDate, formatDay }: { cvs: readonly { id: string; code: string }[]; formatIsoDate: (iso: string) => string; formatDay: (d: Date) => string }) {
  if (!cvs.length) return null;
  let found: Map<string, WorkerTravelStep>;
  let t: TFunction;
  try {
    if (await featureOff(MEDICAL_VISA_FEATURE)) return null;
    [found, t] = await Promise.all([getWorkerTravelSteps(cvs.map((cv) => cv.id)), getT("worker-travel-steps")]);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Worker travel steps failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  const shown = cvs.filter((cv) => found.has(cv.id));
  if (!shown.length) return null;
  return (
    <>
      {shown.map((cv) => (
        <WorkerStepCard key={cv.id} code={cv.code} steps={found.get(cv.id)!} t={t} formatIsoDate={formatIsoDate} formatDay={formatDay} />
      ))}
    </>
  );
}
