import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { CUSTOM_FIELD_KINDS, type CustomFieldKind } from "@/db/schema/form-custom-fields";
import { sp as pick, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { countActiveFields } from "@/modules/form-fields/queries";
import { CUSTOM_FIELD_FORM_LABELS, CUSTOM_FIELD_KIND_HINTS, CUSTOM_FIELD_KIND_LABELS, isCustomFieldForm } from "@/modules/form-fields/schemas";
import { getSetting } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";

import { SETTINGS_CRUMB } from "../../../_components/settings-nav";
import { FieldForm } from "../../_components/field-form";
import { formFieldsHref, formFieldsListHref } from "../../_components/paths";
import { SensitiveQuestionsNote } from "../../_components/sensitive-note";

export const metadata: Metadata = { title: "Add a question" };

/** Add a question to one form (settings.manage): first the kind of answer, then the wording. */
export default async function NewFormFieldPage({ params, searchParams }: { params: Promise<{ form: string }>; searchParams: Promise<SearchParams> }) {
  await requireStaff("settings.manage");
  await requireFeature("forms.custom_fields");
  const [{ form }, sp] = await Promise.all([params, searchParams]);
  if (!isCustomFieldForm(form)) notFound();
  const requested = pick(sp, "kind");
  const kind = (CUSTOM_FIELD_KINDS as readonly string[]).includes(requested ?? "") ? (requested as CustomFieldKind) : null;
  const [limit, active] = await Promise.all([getSetting("custom_fields.max_per_form"), countActiveFields(form)]);
  const listHref = formFieldsListHref(form);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Add a question to ${CUSTOM_FIELD_FORM_LABELS[form]}`}
        description="The question goes at the end of the extra questions; change the order on the list."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, SETTINGS_CRUMB, { label: "Form fields", href: listHref }, { label: "Add a question" }]}
      />
      <SensitiveQuestionsNote />
      {active >= limit ? (
        <Callout tone="info" title={`This form has the most questions allowed (${limit})`}>
          Archive a question, or raise the limit on{" "}
          <Link href={listHref} className="font-medium underline underline-offset-4">
            Form fields
          </Link>
          , to add another.
        </Callout>
      ) : kind ? (
        <SectionCard title={`${CUSTOM_FIELD_KIND_LABELS[kind]} question`} description={`${CUSTOM_FIELD_KIND_HINTS[kind]} The kind cannot change later.`}>
          <FieldForm form={form} kind={kind} field={null} />
        </SectionCard>
      ) : (
        <SectionCard title="What kind of answer?" description="Choose one. The kind cannot change once the question is added.">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="field-kinds">
            {CUSTOM_FIELD_KINDS.map((k) => (
              <li key={k}>
                <Link
                  href={`${formFieldsHref(form)}/new?kind=${k}`}
                  className="flex h-full min-h-11 flex-col gap-1 rounded-xl border border-border bg-white p-4 hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="text-sm font-semibold text-foreground">{CUSTOM_FIELD_KIND_LABELS[k]}</span>
                  <span className="text-xs text-muted-foreground">{CUSTOM_FIELD_KIND_HINTS[k]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
