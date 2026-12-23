"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { FormField } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/actions";
import { EMPTY_EXPERIENCE_ROW, MAX_EXPERIENCE_ROWS, type CvExperienceGroup, type CvExperienceRowValues } from "@/modules/cv-maker/schemas";
import type { CvMakerLabels } from "@/modules/cv-maker/types";

const INPUT = "h-11 text-base";

type Row = { key: number; values: CvExperienceRowValues };

/** "Job {n}" → "Job 2". */
export function withNumber(template: string, n: number): string {
  return template.replace("{n}", String(n));
}

/**
 * One experience table of the CV (abroad or in India): rows of company, place, from, to ("I work here now") and job
 * title. Inputs are named `<group>.<index>.<field>` so server errors land on them; rows the worker leaves blank are
 * ignored by the server. One empty row is shown when there are none, so the form also works without JavaScript.
 */
export function ExperienceRows({
  group,
  legend,
  hint,
  labels,
  initial,
  state,
  onRowsChange,
}: {
  group: CvExperienceGroup;
  legend: string;
  hint: string;
  labels: CvMakerLabels["row"];
  initial: CvExperienceRowValues[];
  state: ActionState<unknown>;
  /** Rows were added or removed (old error positions no longer match). */
  onRowsChange: () => void;
}) {
  const start = initial.length ? initial : [EMPTY_EXPERIENCE_ROW];
  const nextKey = useRef(start.length);
  const [rows, setRows] = useState<Row[]>(() => start.map((values, key) => ({ key, values })));

  const add = () => {
    const key = nextKey.current++;
    setRows((current) => (current.length >= MAX_EXPERIENCE_ROWS ? current : [...current, { key, values: EMPTY_EXPERIENCE_ROW }]));
    onRowsChange();
  };
  const remove = (key: number) => {
    setRows((current) => current.filter((r) => r.key !== key));
    onRowsChange();
  };
  const setCurrent = (key: number, current: boolean) => setRows((list) => list.map((r) => (r.key === key ? { ...r, values: { ...r.values, current } } : r)));

  return (
    <fieldset className="space-y-4">
      <legend className="font-heading text-lg font-semibold text-foreground">{legend}</legend>
      <p className="text-sm text-muted-foreground">{hint}</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{labels.none}</p> : null}
      <ol className="space-y-4">
        {rows.map((row, index) => {
          const name = (field: string) => `${group}.${index}.${field}`;
          const title = withNumber(labels.title, index + 1);
          return (
            <li key={row.key} className="space-y-3 rounded-xl border border-border bg-surface-subtle p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-foreground">{title}</h3>
                <Button type="button" variant="ghost" size="sm" onClick={() => remove(row.key)} className="min-h-11 text-danger-strong">
                  <Trash2 aria-hidden="true" className="size-4" />
                  {withNumber(labels.remove, index + 1)}
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label={labels.organisation} name={name("organisation")} state={state}>
                  <Input maxLength={160} defaultValue={row.values.organisation} autoComplete="organization" className={INPUT} />
                </FormField>
                <FormField label={labels.designation} name={name("designation")} state={state}>
                  <Input maxLength={120} defaultValue={row.values.designation} autoComplete="organization-title" className={INPUT} />
                </FormField>
                <FormField label={labels.location} name={name("location")} state={state} className="sm:col-span-2">
                  <Input maxLength={120} defaultValue={row.values.location} className={INPUT} />
                </FormField>
                <FormField label={labels.from} name={name("from")} state={state}>
                  <Input type="date" defaultValue={row.values.from} className={INPUT} />
                </FormField>
                {row.values.current ? null : (
                  <FormField label={labels.to} name={name("to")} state={state}>
                    <Input type="date" defaultValue={row.values.to} className={INPUT} />
                  </FormField>
                )}
              </div>
              <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
                <input
                  type="checkbox"
                  name={name("current")}
                  value="true"
                  checked={row.values.current}
                  onChange={(e) => setCurrent(row.key, e.target.checked)}
                  className="size-5 shrink-0 rounded border-input accent-[var(--brand-navy)]"
                />
                {labels.current}
              </label>
            </li>
          );
        })}
      </ol>
      {rows.length < MAX_EXPERIENCE_ROWS ? (
        <Button type="button" variant="outline" onClick={add} className="min-h-11">
          <Plus aria-hidden="true" className="size-4" />
          {labels.add}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{labels.max}</p>
      )}
    </fieldset>
  );
}
