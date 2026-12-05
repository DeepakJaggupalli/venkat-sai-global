import { ArrowRight, Plane } from "lucide-react";
import Link from "next/link";

import { KeyValueList, type KeyValueItem } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Progress } from "@/components/ui/progress";
import type { TFunction } from "@/i18n/server";
import { countryLabel } from "@/modules/family-contacts/rules";
import { emigrationStatusLabel, medicalStatusLabel, mobilisationStatusLabel, visaStatusLabel } from "@/modules/travel-documents/labels";
import { isPreDepartureStatus, mobilisationTone, travelProgress } from "@/modules/travel-documents/rules";
import { travelItemSources } from "@/modules/travel-documents/sources";
import type { TravelMobilisation } from "@/modules/travel-documents/types";

import { passportCheck } from "../_lib/passport";
import { ChecklistRow } from "./checklist-row";
import { PassportNotice } from "./passport-notice";

/**
 * One journey on the application track: progress over the required items, what is the worker's turn, every
 * candidate-visible checklist item (also what Venkat Sai or the employer arranges), the passport check while the
 * trip is being prepared, and the travel facts written for the worker. Never notes, the visa number or references.
 */
export function MobilisationCard({
  journey,
  passportExpiry,
  today,
  locale,
  t,
  tJobs,
  formatIsoDate,
}: {
  journey: TravelMobilisation;
  /** From the worker's profile (self-declared). */
  passportExpiry: string | null;
  today: string;
  locale: string;
  t: TFunction;
  tJobs: TFunction;
  formatIsoDate: (iso: string) => string;
}) {
  const m = journey.mobilisation;
  const progress = travelProgress(m.checklist);
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const country = countryLabel(journey.destinationCountryCode, null, locale) ?? journey.destinationCountryCode;
  const facts: KeyValueItem[] = [
    { key: "visa", label: t("fact.visa"), value: visaStatusLabel(t, m.visaStatus) },
    { key: "medical", label: t("fact.medical"), value: medicalStatusLabel(t, m.medicalStatus) },
    { key: "emigration", label: t("fact.emigration"), value: emigrationStatusLabel(t, m.emigrationClearanceStatus) },
    { key: "pdot", label: t("fact.pdot"), value: m.pdosCompleted ? t("fact.pdotDone") : t("fact.pdotNotDone") },
    { key: "travelDate", label: t("fact.travelDate"), value: m.travelDate ? formatIsoDate(m.travelDate) : t("fact.notBooked") },
    ...(m.flightDetails ? [{ key: "flight", label: t("fact.flight"), value: <span className="whitespace-pre-line">{m.flightDetails}</span>, fullWidth: true }] : []),
    ...(m.accommodationDetails ? [{ key: "accommodation", label: t("fact.accommodation"), value: <span className="whitespace-pre-line">{m.accommodationDetails}</span>, fullWidth: true }] : []),
    ...(m.candidateInstructions ? [{ key: "instructions", label: t("fact.instructions"), value: <span className="whitespace-pre-line">{m.candidateInstructions}</span>, fullWidth: true }] : []),
  ];

  return (
    <div data-testid={`travel-mobilisation-${m.code}`}>
      <SectionCard
        icon={<Plane aria-hidden="true" />}
        title={`${journey.jobTitle} · ${journey.employerName}`}
        description={[t("job.reference", { code: m.code }), t("job.destination", { country })].join(" · ")}
        action={
          <StatusBadge tone={mobilisationTone(m.status)} srPrefix={t("job.status")}>
            {mobilisationStatusLabel(t, m.status)}
          </StatusBadge>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground" data-testid="travel-progress">
              {t("job.progress", { done: progress.done, total: progress.total })}
            </p>
            <Progress value={percent} aria-label={t("job.progressLabel")} aria-valuetext={t("job.progress", { done: progress.done, total: progress.total })} className="h-2" />
            <p className="text-sm text-foreground">
              {progress.yourTurn ? <span className="font-semibold">{t("job.yourTurn", { count: progress.yourTurn })}</span> : t("job.nothingForYou")}
              {progress.beingChecked ? <span className="text-muted-foreground"> · {t("job.beingChecked", { count: progress.beingChecked })}</span> : null}
            </p>
          </div>

          {isPreDepartureStatus(m.status) ? (
            <PassportNotice check={passportCheck({ expiry: passportExpiry, travelDate: m.travelDate, today })} expiry={passportExpiry} formatIsoDate={formatIsoDate} t={t} testId="travel-passport-check" />
          ) : null}

          <section aria-labelledby={`travel-checklist-${m.id}`} className="space-y-2">
            <h3 id={`travel-checklist-${m.id}`} className="font-heading text-base font-semibold text-foreground">
              {t("job.checklist")}
            </h3>
            <ul className="divide-y rounded-lg border">
              {m.checklist.map((item) => (
                <ChecklistRow
                  key={item.id}
                  item={item}
                  file={item.fileId ? (journey.files[item.fileId] ?? null) : null}
                  sources={travelItemSources(item.key)}
                  t={t}
                  tJobs={tJobs}
                  formatIsoDate={formatIsoDate}
                />
              ))}
            </ul>
          </section>

          <section aria-labelledby={`travel-facts-${m.id}`} className="space-y-2">
            <h3 id={`travel-facts-${m.id}`} className="font-heading text-base font-semibold text-foreground">
              {t("fact.title")}
            </h3>
            <KeyValueList items={facts} columns={2} />
          </section>

          <Link href={`/talent/applications/${journey.applicationId}`} className="inline-flex items-center gap-1 text-sm font-medium text-teal-strong underline underline-offset-2">
            {t("job.openApplication")}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </SectionCard>
    </div>
  );
}
