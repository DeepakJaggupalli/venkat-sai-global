import type { CustomFieldAnswers, CustomFieldOption, FormCustomFieldRow } from "@/db/schema/form-custom-fields";

import type { CustomFieldView } from "./schemas";

/**
 * Question wording in the page language (client-safe). Hindi and Telugu are typed by staff; when they are empty the
 * English wording is shown. Staff views and Excel downloads always use English.
 */

type Worded = { label: string; labelHi?: string | null; labelTe?: string | null };

export function pickLabel(row: Worded, locale: string): string {
  if (locale === "hi" && row.labelHi) return row.labelHi;
  if (locale === "te" && row.labelTe) return row.labelTe;
  return row.label;
}

export function pickHelp(row: Pick<FormCustomFieldRow, "help" | "helpHi" | "helpTe">, locale: string): string | null {
  if (locale === "hi" && row.helpHi) return row.helpHi;
  if (locale === "te" && row.helpTe) return row.helpTe;
  return row.help ?? null;
}

export function pickOptionLabel(option: CustomFieldOption, locale: string): string {
  return pickLabel(option, locale);
}

/** A field row as a public form shows it. */
export function fieldView(row: FormCustomFieldRow, locale: string): CustomFieldView {
  return {
    key: row.key,
    kind: row.kind,
    label: pickLabel(row, locale),
    help: pickHelp(row, locale),
    required: row.required,
    options: row.kind === "choice" ? row.options.map((o) => ({ value: o.value, label: pickOptionLabel(o, locale) })) : [],
  };
}

/** An answer in English for staff and downloads: Yes/No, the option's English label (or the stored value if the option was removed). */
export function answerText(field: Pick<FormCustomFieldRow, "kind" | "options"> | undefined, value: CustomFieldAnswers[string] | undefined): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (field?.kind === "choice") return field.options.find((o) => o.value === value)?.label ?? String(value);
  return String(value);
}
