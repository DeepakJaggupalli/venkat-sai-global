import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import type { CustomFieldForm } from "@/db/schema/form-custom-fields";
import { formatDate } from "@/lib/format";
import { answerText } from "@/modules/form-fields/labels";
import { allFields, customAnswersFor } from "@/modules/form-fields/queries";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * Answers to the staff-defined extra questions on one submission (CV, requirement or call-back), in English. The page
 * has already checked the record's own permission. Shown while forms.custom_fields is on (off: the page looks as
 * before; the answers stay stored with the record); archived questions are marked "(no longer asked)". Nothing is
 * rendered when the record has no answers.
 */
export async function CustomAnswersCard({ form, recordId }: { form: CustomFieldForm; recordId: string }) {
  if (!(await featureOn("forms.custom_fields"))) return null;
  const [answersById, fields] = await Promise.all([customAnswersFor(form, [recordId]), allFields(form)]);
  const answers = answersById.get(recordId);
  if (!answers || !Object.keys(answers).length) return null;

  const known = new Set(fields.map((f) => f.key));
  const items = [
    ...fields
      .filter((field) => answers[field.key] !== undefined)
      .map((field) => {
        const value = answers[field.key];
        return {
          key: field.key,
          label: field.active ? field.label : `${field.label} (no longer asked)`,
          value: field.kind === "date" && typeof value === "string" ? formatDate(value, { timeZone: "UTC" }) : answerText(field, value),
        };
      }),
    ...Object.keys(answers)
      .filter((key) => !known.has(key))
      .map((key) => ({ key, label: key, value: answerText(undefined, answers[key]) })),
  ];

  return (
    <SectionCard title="Extra questions" description="Answers to the questions added in Settings, Form fields. Staff only; never sent in messages.">
      <KeyValueList items={items} dense />
    </SectionCard>
  );
}
