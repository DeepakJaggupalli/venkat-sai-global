"use client";

import { Plus, Trash2 } from "lucide-react";

import { FormField } from "@/components/shared/form";
import { CurrencySelect, SearchableSelect, SimpleSelect } from "@/components/shared/selects";
import { TagInput } from "@/components/shared/tag-input";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { FieldErrors } from "@/lib/actions";

import { salaryPeriodOptions } from "../labels";
import { amountFromText, salaryPhrase } from "../look/salary";
import type { RequirementLineDraft } from "../requirement-lines-data";

type LinesProps = {
  lines: RequirementLineDraft[];
  errors: FieldErrors;
  onChange: (key: string, patch: Partial<RequirementLineDraft>) => void;
};

const MAX_LINES = 50;

export const tradeName = (line: RequirementLineDraft, index: number) => line.roleTitle.trim() || `Trade ${index + 1}`;

/** Error messages of one line field ("lines.0.roleTitle"). */
const lineErrors = (errors: FieldErrors, index: number, field: keyof RequirementLineDraft) => errors[`lines.${index}.${field}`];

function LineCard({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="space-y-4 rounded-2xl border border-border bg-background p-4 shadow-xs sm:p-5" data-testid="wizard-line">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-heading text-base font-semibold text-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </li>
  );
}

/** Step 1: the trade itself (role, category, experience, qualification, skills, notes). Add or remove trades here. */
export function TradeBasicsFields({ lines, errors, onChange, categories, onAdd, onRemove }: LinesProps & { categories: SelectOption[]; onAdd: () => void; onRemove: (key: string) => void }) {
  return (
    <div className="space-y-4">
      {errors.lines?.[0] ? (
        <p className="text-sm font-medium text-danger-strong" role="alert">
          {errors.lines[0]}
        </p>
      ) : null}
      <ol className="space-y-4">
        {lines.map((line, i) => (
          <LineCard
            key={line.key}
            title={`Trade ${i + 1}`}
            action={
              <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(line.key)} disabled={lines.length < 2}>
                <Trash2 aria-hidden="true" /> Remove<span className="sr-only"> trade {i + 1}</span>
              </Button>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Role or trade" name={`lines.${i}.roleTitle`} required errors={lineErrors(errors, i, "roleTitle")} hint="For example Pipe fitter or 6G welder.">
                {(f) => <Input id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} aria-required value={line.roleTitle} onChange={(e) => onChange(line.key, { roleTitle: e.target.value })} maxLength={160} />}
              </FormField>
              <FormField label="Category" name={`lines.${i}.jobCategoryId`} optional errors={lineErrors(errors, i, "jobCategoryId")}>
                {(f) => (
                  <SearchableSelect
                    id={f.id}
                    aria-invalid={f["aria-invalid"]}
                    aria-describedby={f["aria-describedby"]}
                    options={categories}
                    value={line.jobCategoryId}
                    onValueChange={(v) => onChange(line.key, { jobCategoryId: v })}
                    placeholder="Choose a category"
                    allowClear
                  />
                )}
              </FormField>
              <FormField label="Minimum experience (years)" name={`lines.${i}.experienceMinYears`} optional errors={lineErrors(errors, i, "experienceMinYears")}>
                {(f) => <Input id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} type="number" inputMode="numeric" min={0} max={60} value={line.experienceMinYears} onChange={(e) => onChange(line.key, { experienceMinYears: e.target.value })} />}
              </FormField>
              <FormField label="Maximum experience (years)" name={`lines.${i}.experienceMaxYears`} optional errors={lineErrors(errors, i, "experienceMaxYears")}>
                {(f) => <Input id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} type="number" inputMode="numeric" min={0} max={60} value={line.experienceMaxYears} onChange={(e) => onChange(line.key, { experienceMaxYears: e.target.value })} />}
              </FormField>
              <FormField label="Qualification or certificate" name={`lines.${i}.qualification`} optional errors={lineErrors(errors, i, "qualification")} className="sm:col-span-2">
                {(f) => <Input id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} value={line.qualification} onChange={(e) => onChange(line.key, { qualification: e.target.value })} maxLength={300} placeholder="ITI Fitter, 6G certified" />}
              </FormField>
            </div>
            <FormField label="Skills" name={`lines.${i}.requiredSkills`} optional errors={lineErrors(errors, i, "requiredSkills")} hint="Press Enter after each skill.">
              {(f) => <TagInput id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} value={line.requiredSkills} onChange={(tags) => onChange(line.key, { requiredSkills: tags })} maxTags={30} maxLength={80} placeholder="Add a skill" />}
            </FormField>
            <FormField label="Notes for this trade" name={`lines.${i}.notes`} optional errors={lineErrors(errors, i, "notes")}>
              {(f) => <Textarea id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} value={line.notes} onChange={(e) => onChange(line.key, { notes: e.target.value })} rows={2} maxLength={2000} />}
            </FormField>
          </LineCard>
        ))}
      </ol>
      <Button type="button" variant="outline" onClick={onAdd} disabled={lines.length >= MAX_LINES}>
        <Plus aria-hidden="true" /> Add another trade
      </Button>
    </div>
  );
}

/** Step 2: number of workers per trade, with the total. */
export function TradeWorkersFields({ lines, errors, onChange }: LinesProps) {
  const total = lines.reduce((sum, l) => sum + (Number.parseInt(l.positions, 10) || 0), 0);
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border rounded-2xl border border-border bg-background">
        {lines.map((line, i) => (
          <li key={line.key} className="px-4 py-3 sm:px-5">
            <FormField label={tradeName(line, i)} name={`lines.${i}.positions`} required errors={lineErrors(errors, i, "positions")} className="sm:grid-cols-[1fr_10rem] sm:items-center sm:gap-x-4">
              {(f) => (
                <Input
                  id={f.id}
                  aria-invalid={f["aria-invalid"]}
                  aria-describedby={f["aria-describedby"]}
                  aria-required
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100000}
                  value={line.positions}
                  onChange={(e) => onChange(line.key, { positions: e.target.value })}
                  className="tabular-nums"
                />
              )}
            </FormField>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {lines.length} {lines.length === 1 ? "trade" : "trades"} · <span className="font-medium text-foreground tabular-nums">{total}</span> {total === 1 ? "worker" : "workers"} in total
      </p>
    </div>
  );
}

/** Step 4: salary per trade, each in its own currency and period, with a plain-words preview. */
export function TradePayFields({ lines, errors, onChange, currencies }: LinesProps & { currencies: SelectOption[] }) {
  return (
    <ol className="space-y-4">
      {lines.map((line, i) => {
        const preview = salaryPhrase(amountFromText(line.salaryMin), amountFromText(line.salaryMax), line.salaryCurrency, line.salaryPeriod);
        return (
          <LineCard key={line.key} title={tradeName(line, i)}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField label="Salary from" name={`lines.${i}.salaryMin`} optional errors={lineErrors(errors, i, "salaryMin")}>
                {(f) => <Input id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} type="number" inputMode="decimal" min={0} step="0.01" value={line.salaryMin} onChange={(e) => onChange(line.key, { salaryMin: e.target.value })} className="tabular-nums" />}
              </FormField>
              <FormField label="Salary to" name={`lines.${i}.salaryMax`} optional errors={lineErrors(errors, i, "salaryMax")}>
                {(f) => <Input id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} type="number" inputMode="decimal" min={0} step="0.01" value={line.salaryMax} onChange={(e) => onChange(line.key, { salaryMax: e.target.value })} className="tabular-nums" />}
              </FormField>
              <FormField label="Currency" name={`lines.${i}.salaryCurrency`} optional errors={lineErrors(errors, i, "salaryCurrency")}>
                {(f) => <CurrencySelect id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} options={currencies} value={line.salaryCurrency} onValueChange={(v) => onChange(line.key, { salaryCurrency: v })} placeholder="Choose" allowClear />}
              </FormField>
              <FormField label="Paid" name={`lines.${i}.salaryPeriod`} optional errors={lineErrors(errors, i, "salaryPeriod")}>
                {(f) => <SimpleSelect id={f.id} aria-invalid={f["aria-invalid"]} aria-describedby={f["aria-describedby"]} options={salaryPeriodOptions} value={line.salaryPeriod} onValueChange={(v) => onChange(line.key, { salaryPeriod: v })} placeholder="Choose" allowClear />}
              </FormField>
            </div>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {preview ? (
                <>
                  Shown as: <span className="font-medium text-foreground tabular-nums">{preview}</span>
                </>
              ) : (
                "No salary given yet."
              )}
            </p>
          </LineCard>
        );
      })}
    </ol>
  );
}
