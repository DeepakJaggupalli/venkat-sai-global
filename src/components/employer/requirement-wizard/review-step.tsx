"use client";

import { Pencil } from "lucide-react";
import type { ReactNode } from "react";

import { Flag } from "@/components/public/flag";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import type { FileSummary } from "@/modules/files/types";
import { REQUIREMENT_BENEFIT_OPTIONS, REQUIREMENT_INTERVIEW_METHOD_LABELS, REQUIREMENT_KIND_LABELS, REQUIREMENT_URGENCY_LABELS } from "@/modules/operations/constants";

import { amountFromText, salaryPhrase } from "../look/salary";
import { SpecRows, type SpecRow } from "../look/spec-rows";
import type { RequirementLineDraft } from "../requirement-lines-data";
import { tradeName } from "./line-fields";
import { STEP_INDEX, WIZARD_STEPS, type FormStepId } from "./steps";

type Values = Record<string, unknown>;

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);
const yes = (v: unknown) => v === "true" || v === "on";
const labelOf = (options: SelectOption[], value: unknown) => {
  const v = text(value);
  return v ? (options.find((o) => o.value === v)?.label ?? v) : null;
};
const lookup = (labels: Record<string, string>, value: unknown) => {
  const v = text(value);
  return v ? (labels[v] ?? v) : null;
};
const benefitLabel = (b: string) => REQUIREMENT_BENEFIT_OPTIONS.find((o) => o.value === b)?.label ?? b;
const formatDay = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
};
const experience = (l: RequirementLineDraft) => {
  const min = l.experienceMinYears.trim();
  const max = l.experienceMaxYears.trim();
  if (!min && !max) return null;
  if (min && max) return `${min} to ${max} years`;
  return min ? `At least ${min} years` : `Up to ${max} years`;
};

function ReviewBlock({ step, onEdit, children }: { step: FormStepId; onEdit: (step: FormStepId) => void; children: ReactNode }) {
  const title = WIZARD_STEPS[STEP_INDEX[step]]!.title;
  return (
    <section aria-labelledby={`review-${step}`} className="space-y-3 rounded-2xl border border-border bg-background p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 id={`review-${step}`} className="font-heading text-base font-semibold text-foreground">
          {title}
        </h3>
        <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(step)}>
          <Pencil aria-hidden="true" /> Edit<span className="sr-only"> {title.toLowerCase()}</span>
        </Button>
      </div>
      {children}
    </section>
  );
}

/** Step 9: a read-only summary of what will be posted, with an Edit button per step. */
export function ReviewSummary({
  values,
  lines,
  files,
  options,
  onEdit,
}: {
  values: Values;
  lines: RequirementLineDraft[];
  files: FileSummary[];
  options: { countries: SelectOption[]; industries: SelectOption[]; categories: SelectOption[] };
  onEdit: (step: FormStepId) => void;
}) {
  const total = lines.reduce((sum, l) => sum + (Number.parseInt(l.positions, 10) || 0), 0);
  const benefits = list(values.benefits).map(benefitLabel);
  const country = text(values.countryCode);
  const months = text(values.contractDurationMonths);
  const contact = [text(values.contactName), text(values.contactDesignation)].filter(Boolean).join(", ");
  const contactWays = [text(values.contactEmail), text(values.contactPhone)].filter(Boolean).join(" · ");

  const rows: Record<FormStepId, SpecRow[]> = {
    job: [
      { key: "title", label: "Requirement title", value: text(values.title) },
      { key: "kind", label: "Type", value: lookup(REQUIREMENT_KIND_LABELS, values.kind) },
      { key: "industry", label: "Industry", value: labelOf(options.industries, values.industryId) },
      { key: "description", label: "Description", value: text(values.description) ? <span className="whitespace-pre-line">{text(values.description)}</span> : null },
      ...lines.map((l, i) => ({
        key: `trade-${l.key}`,
        label: `Trade ${i + 1}`,
        value: tradeName(l, i),
        hint: [labelOf(options.categories, l.jobCategoryId), experience(l), l.qualification.trim() || null, l.requiredSkills.length ? l.requiredSkills.join(", ") : null].filter(Boolean).join(" · ") || undefined,
      })),
    ],
    workers: [
      ...lines.map((l, i) => ({ key: `positions-${l.key}`, label: tradeName(l, i), value: l.positions.trim() ? `${l.positions.trim()} ${l.positions.trim() === "1" ? "worker" : "workers"}` : null })),
      { key: "total", label: "Workers in total", value: total },
      { key: "joining", label: "Joining by", value: formatDay(text(values.joiningBy)) },
      { key: "urgency", label: "Urgency", value: lookup(REQUIREMENT_URGENCY_LABELS, values.urgency) },
    ],
    place: [
      {
        key: "country",
        label: "Country",
        value: country ? (
          <span className="inline-flex items-center gap-2">
            <Flag code={country} />
            {labelOf(options.countries, country)}
          </span>
        ) : null,
      },
      { key: "cities", label: "Cities or sites", value: text(values.locations) },
    ],
    pay: [
      ...lines.map((l, i) => ({
        key: `salary-${l.key}`,
        label: tradeName(l, i),
        value: salaryPhrase(amountFromText(l.salaryMin), amountFromText(l.salaryMax), l.salaryCurrency, l.salaryPeriod),
      })),
      { key: "benefits", label: "Benefits", value: benefits.length ? benefits.join(", ") : null },
    ],
    living: [
      { key: "accommodation", label: "Accommodation", value: yes(values.accommodationProvided) ? "Provided" : "Not provided" },
      { key: "food", label: "Food", value: yes(values.foodProvided) ? "Provided" : "Not provided" },
      { key: "transport", label: "Transport", value: yes(values.transportProvided) ? "Provided" : "Not provided" },
      { key: "hours", label: "Working hours", value: text(values.workingHours) },
      { key: "languages", label: "Languages", value: text(values.languageRequirements) },
    ],
    contract: [{ key: "months", label: "Contract length", value: months ? `${months} ${months === "1" ? "month" : "months"}` : null }],
    interview: [
      { key: "method", label: "Interview", value: lookup(REQUIREMENT_INTERVIEW_METHOD_LABELS, values.interviewMethod), hint: text(values.interviewDetails) ?? undefined },
      { key: "test", label: "Trade test", value: yes(values.assessmentRequired) ? "Required" : "Not required", hint: yes(values.assessmentRequired) ? (text(values.assessmentDetails) ?? undefined) : undefined },
    ],
    documents: [
      { key: "docs", label: "Documents candidates need", value: text(values.documentationRequirements) ? <span className="whitespace-pre-line">{text(values.documentationRequirements)}</span> : null },
      { key: "files", label: "Your files", value: files.length ? files.map((f) => f.name).join(", ") : null },
      { key: "contact", label: "Contact person", value: contact || "Your own account details", hint: contactWays || undefined },
    ],
  };

  return (
    <div className="space-y-4">
      {(Object.keys(rows) as FormStepId[]).map((step) => (
        <ReviewBlock key={step} step={step} onEdit={onEdit}>
          <SpecRows rows={rows[step]} />
        </ReviewBlock>
      ))}
    </div>
  );
}
