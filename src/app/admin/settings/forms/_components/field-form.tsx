"use client";

import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import type { CustomFieldForm, CustomFieldKind, FormCustomFieldRow } from "@/db/schema/form-custom-fields";
import { createFieldAction, updateFieldAction } from "@/modules/form-fields/actions";
import { CUSTOM_HELP_MAX, CUSTOM_LABEL_MAX, TRANSLATED_FORMS } from "@/modules/form-fields/schemas";

import { OptionsEditor } from "./options-editor";
import { formFieldsListHref } from "./paths";

type Editable = Pick<FormCustomFieldRow, "id" | "label" | "labelHi" | "labelTe" | "help" | "helpHi" | "helpTe" | "required" | "showInExport" | "options">;

function fieldSpecs(translated: boolean, field: Editable | null): AdminFieldSpec[] {
  const wording: AdminFieldSpec[] = [
    { name: "label", label: "Question (English)", required: true, defaultValue: field?.label, wide: true, placeholder: "For example: Can you work night shifts?", hint: `Up to ${CUSTOM_LABEL_MAX} characters.` },
    { name: "help", label: "Help text (English)", optional: true, defaultValue: field?.help, wide: true, hint: `A short line under the question, up to ${CUSTOM_HELP_MAX} characters.` },
  ];
  const translations: AdminFieldSpec[] = translated
    ? [
        { name: "labelHi", label: "Question in Hindi", optional: true, defaultValue: field?.labelHi, hint: "Typed by staff. Empty: English is shown." },
        { name: "labelTe", label: "Question in Telugu", optional: true, defaultValue: field?.labelTe, hint: "Typed by staff. Empty: English is shown." },
        { name: "helpHi", label: "Help text in Hindi", optional: true, defaultValue: field?.helpHi },
        { name: "helpTe", label: "Help text in Telugu", optional: true, defaultValue: field?.helpTe },
      ]
    : [];
  return [
    ...wording,
    ...translations,
    { name: "required", label: "Required (the form cannot be sent without an answer)", kind: "checkbox", defaultValue: field?.required ?? false, wide: true },
    { name: "showInExport", label: "Include the answers in Excel downloads", kind: "checkbox", defaultValue: field?.showInExport ?? true, wide: true },
  ];
}

/** Add a question (form and kind chosen before) or edit one (its kind and key never change). */
export function FieldForm({ form, kind, field }: { form: CustomFieldForm; kind: CustomFieldKind; field: Editable | null }) {
  const translated = TRANSLATED_FORMS.includes(form);
  const options = kind === "choice" ? <OptionsEditor initial={field?.options ?? []} translated={translated} /> : null;
  return field ? (
    <ActionForm action={updateFieldAction} fields={fieldSpecs(translated, field)} hidden={{ id: field.id }} columns={2} submitLabel="Save question" successHref={formFieldsListHref(form)} testId="form-field-edit">
      {options}
    </ActionForm>
  ) : (
    <ActionForm action={createFieldAction} fields={fieldSpecs(translated, null)} hidden={{ form, kind }} columns={2} submitLabel="Add question" successHref={formFieldsListHref(form)} testId="form-field-new">
      {options}
    </ActionForm>
  );
}
