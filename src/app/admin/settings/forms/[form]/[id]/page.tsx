import { Archive, RotateCcw } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { archiveFieldAction, restoreFieldAction } from "@/modules/form-fields/actions";
import { getField } from "@/modules/form-fields/queries";
import { CUSTOM_FIELD_FORM_LABELS, CUSTOM_FIELD_KIND_LABELS, isCustomFieldForm, TRANSLATED_FORMS } from "@/modules/form-fields/schemas";
import { requireFeature } from "@/modules/settings/feature-gate";

import { SETTINGS_CRUMB } from "../../../_components/settings-nav";
import { FieldForm } from "../../_components/field-form";
import { formFieldsListHref } from "../../_components/paths";
import { SensitiveQuestionsNote } from "../../_components/sensitive-note";

export const metadata: Metadata = { title: "Form question" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One extra question (settings.view; editing needs settings.manage). Its key and kind never change. */
export default async function FormFieldPage({ params }: { params: Promise<{ form: string; id: string }> }) {
  const ctx = await requireStaff("settings.view");
  await requireFeature("forms.custom_fields");
  const { form, id } = await params;
  if (!isCustomFieldForm(form) || !UUID.test(id)) notFound();
  const field = await getField(id);
  if (!field || field.form !== form) notFound();
  const canManage = staffCan(ctx, "settings.manage");
  const translated = TRANSLATED_FORMS.includes(form);
  const listHref = formFieldsListHref(form);

  return (
    <div className="space-y-6">
      <PageHeader
        title={field.label}
        eyebrow={CUSTOM_FIELD_FORM_LABELS[form]}
        status={field.active ? <StatusBadge tone="success">On the form</StatusBadge> : <StatusBadge tone="neutral">Archived</StatusBadge>}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, SETTINGS_CRUMB, { label: "Form fields", href: listHref }, { label: field.label }]}
        actions={
          canManage
            ? field.active
              ? (
                  <ActionButton
                    action={archiveFieldAction.bind(null, { id: field.id })}
                    icon={<Archive aria-hidden="true" />}
                    confirm={{ title: "Archive this question?", description: "It leaves the form now. Earlier answers stay on each record, marked as no longer asked.", confirmLabel: "Archive" }}
                  >
                    Archive
                  </ActionButton>
                )
              : (
                  <ActionButton action={restoreFieldAction.bind(null, { id: field.id })} icon={<RotateCcw aria-hidden="true" />}>
                    Restore
                  </ActionButton>
                )
            : undefined
        }
      />

      <SectionCard title="About this question">
        <KeyValueList
          columns={2}
          dense
          items={[
            { key: "kind", label: "Kind of answer", value: `${CUSTOM_FIELD_KIND_LABELS[field.kind]} (cannot change)` },
            { key: "key", label: "Saved as", value: <code className="text-xs">{field.key}</code>, hint: "Answers are stored under this name, so it never changes." },
            { key: "required", label: "Required", value: field.required ? "Yes" : "No" },
            { key: "export", label: "In Excel downloads", value: field.showInExport ? "Yes" : "No" },
            { key: "updated", label: "Last changed", value: <DateText value={field.updatedAt} mode="datetime" timeZone={ctx.user.timezone ?? undefined} /> },
            ...(field.kind === "choice" ? [{ key: "options", label: "Options", value: field.options.map((o) => o.label).join(", "), fullWidth: true }] : []),
            ...(translated && !canManage
              ? [
                  { key: "hi", label: "Hindi (typed by staff)", value: field.labelHi },
                  { key: "te", label: "Telugu (typed by staff)", value: field.labelTe },
                ]
              : []),
          ]}
        />
      </SectionCard>

      {canManage ? (
        <>
          <SensitiveQuestionsNote />
          <SectionCard title="Wording and settings" description={translated ? "Hindi and Telugu are typed by staff and shown as typed; when one is empty, the English wording is shown." : "This form is an English page."}>
            <FieldForm form={form} kind={field.kind} field={field} />
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
