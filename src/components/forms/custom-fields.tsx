"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { answerSchemaFor, customFieldName, CUSTOM_TEXT_MAX, type CustomFieldsProps, type CustomFieldView, type CustomFieldWords } from "@/modules/form-fields/schemas";

export type { CustomFieldsProps };

const SELECT =
  "h-12 w-full rounded-lg border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const INPUT = "h-12 text-base";

/** Yes / No as real radio buttons styled as pills (keyboard focus visible). */
const PILL =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-white px-5 text-sm font-medium text-foreground transition-colors hover:border-[#c9cdd5] has-checked:border-foreground has-checked:bg-foreground has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

type Errors = Record<string, string[] | undefined>;

function YesNo({ field, words, errors }: { field: CustomFieldView; words: CustomFieldWords; errors?: string[] }) {
  const id = useId();
  const name = customFieldName(field.key);
  const error = errors?.[0];
  const describedBy = [field.help ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset className="space-y-2" aria-describedby={describedBy} data-field-name={name}>
      <legend className="text-sm leading-snug font-medium text-foreground">
        {field.label}
        {field.required ? (
          <span aria-hidden="true" className="text-danger-strong">
            *
          </span>
        ) : (
          <span className="font-normal text-muted-foreground"> {words.optional}</span>
        )}
      </legend>
      {field.help ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted-foreground">
          {field.help}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {(["yes", "no"] as const).map((value) => (
          <label key={value} className={PILL}>
            <input type="radio" name={name} value={value} required={field.required} aria-describedby={describedBy} className="sr-only" />
            {words[value]}
          </label>
        ))}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger-strong">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function Question({ field, words, errors }: { field: CustomFieldView; words: CustomFieldWords; errors?: string[] }) {
  if (field.kind === "yes_no") return <YesNo field={field} words={words} errors={errors} />;
  const name = customFieldName(field.key);
  return (
    <FormField label={field.label} name={name} required={field.required} optional={!field.required} labels={{ optional: words.optional }} hint={field.help ?? undefined} errors={errors}>
      {field.kind === "choice" ? (
        <select className={SELECT} defaultValue="">
          <option value="">{words.choose}</option>
          {field.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : field.kind === "number" ? (
        <Input type="text" inputMode="decimal" autoComplete="off" maxLength={20} className={cn(INPUT, "tabular-nums")} />
      ) : field.kind === "date" ? (
        <Input type="date" min="1900-01-01" max="2100-12-31" className={INPUT} />
      ) : (
        <Input type="text" maxLength={CUSTOM_TEXT_MAX} className={INPUT} />
      )}
    </FormField>
  );
}

/**
 * The staff-defined extra questions of a public form (inputs named `cf_<key>`), with labels already in the page
 * language. Answers are checked in the browser when the form is sent (the send is stopped and the first question to
 * fix gets focus); the server checks them again and its errors come in through `errors` (the form's field errors).
 */
export function CustomFields({ fields, words, errors, className }: CustomFieldsProps & { errors?: Errors; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [checked, setChecked] = useState<Errors | null>(null);
  const schema = useMemo(() => answerSchemaFor(fields, words), [fields, words]);

  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    const onSubmit = (event: SubmitEvent) => {
      const data = new FormData(form);
      const raw: Record<string, unknown> = {};
      for (const field of fields) raw[customFieldName(field.key)] = data.get(customFieldName(field.key)) ?? undefined;
      const result = schema.safeParse(raw);
      if (result.success) {
        setChecked(null);
        return;
      }
      // Runs before the form's own React handler or action (those listen on the document): stop the send.
      event.preventDefault();
      event.stopImmediatePropagation();
      const next: Errors = {};
      for (const issue of result.error.issues) {
        const name = String(issue.path[0]);
        next[name] = [...(next[name] ?? []), issue.message];
      }
      setChecked(next);
      const first = fields.find((field) => next[customFieldName(field.key)]);
      if (first) root.current?.querySelector<HTMLElement>(`[name="${customFieldName(first.key)}"]`)?.focus();
    };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, [fields, schema]);

  const shown = checked ?? errors ?? {};
  return (
    <div ref={root} className={cn("space-y-5", className)} data-testid="custom-fields">
      {fields.map((field) => (
        <Question key={field.key} field={field} words={words} errors={shown[customFieldName(field.key)]} />
      ))}
    </div>
  );
}
