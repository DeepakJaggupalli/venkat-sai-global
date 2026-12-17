import { ArrowDown, ArrowUp, Archive, ListPlus, RotateCcw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DownloadExcelButton } from "@/components/admin/download-excel-button";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { CUSTOM_FIELD_FORMS, type CustomFieldForm, type FormCustomFieldRow } from "@/db/schema/form-custom-fields";
import { sp as pick, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { archiveFieldAction, moveFieldAction, restoreFieldAction } from "@/modules/form-fields/actions";
import { allFields } from "@/modules/form-fields/queries";
import { CUSTOM_FIELD_FORM_LABELS, CUSTOM_FIELD_KIND_LABELS, CUSTOM_FIELD_SWITCHES, isCustomFieldForm, TRANSLATED_FORMS } from "@/modules/form-fields/schemas";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { SETTINGS_CRUMB } from "../_components/settings-nav";
import { SettingsGroupCard } from "../_components/settings-group-card";
import { loadSettingStates } from "../_lib/settings-admin";
import { formFieldsHref, formFieldsListHref, FORM_DOWNLOAD_PERMISSION } from "./_components/paths";
import { SensitiveQuestionsNote } from "./_components/sensitive-note";

export const metadata: Metadata = { title: "Form fields" };

const FORM_PAGES: Record<CustomFieldForm, string> = { cv: "/send-cv", requirement: "/employers/request", callback: "/call-back" };

function FieldFacts({ field, translated }: { field: FormCustomFieldRow; translated: boolean }) {
  return (
    <p className="text-xs text-muted-foreground">
      {CUSTOM_FIELD_KIND_LABELS[field.kind]}
      {field.kind === "choice" ? ` (${field.options.length} options)` : ""} · {field.required ? "Required" : "Optional"} · {field.showInExport ? "In downloads" : "Not in downloads"}
      {translated ? ` · ${field.labelHi && field.labelTe ? "Hindi and Telugu typed" : "English shown for missing Hindi or Telugu"}` : ""}
    </p>
  );
}

/**
 * Settings, Form fields (settings.view; changes need settings.manage): extra questions on the Send your CV, Request
 * workers and Request a call back forms, in order, with archived questions kept for earlier answers. Answers show on
 * each record and in Excel downloads.
 */
export default async function FormFieldsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("settings.view");
  await requireFeature("forms.custom_fields");
  const sp = await searchParams;
  const requested = pick(sp, "form");
  const form: CustomFieldForm = isCustomFieldForm(requested) ? requested : "cv";
  const canManage = staffCan(ctx, "settings.manage");
  const [fields, limit, on, states] = await Promise.all([allFields(form), getSetting("custom_fields.max_per_form"), enabledFeatures(), loadSettingStates(["custom_fields.max_per_form"])]);
  const active = fields.filter((f) => f.active);
  const archived = fields.filter((f) => !f.active);
  const translated = TRANSLATED_FORMS.includes(form);
  const formOn = on.has(CUSTOM_FIELD_SWITCHES[form]);
  const downloadPermission = form === "cv" ? null : FORM_DOWNLOAD_PERMISSION[form];
  const canDownload = downloadPermission !== null && on.has("forms.custom_fields_export") && (form !== "callback" || on.has("site.callbacks")) && staffCan(ctx, downloadPermission);
  const room = active.length < limit;
  const addHref = `${formFieldsHref(form)}/new`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Form fields"
        description="Extra questions on the public forms: text, number, choice, date or yes/no, required or optional. Answers show to staff on each record and in Excel downloads, never to the person who sent the form."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, SETTINGS_CRUMB, { label: "Form fields" }]}
        actions={[
          ...(canDownload ? [<DownloadExcelButton key="download" href={`/admin/settings/forms/${form}/export`} label="Download answers" />] : []),
          ...(canManage && room ? [{ label: "Add a question", href: addHref, icon: <ListPlus aria-hidden="true" /> }] : []),
        ]}
      />
      <LinkTabs
        label="Forms"
        activeHref={formFieldsListHref(form)}
        items={CUSTOM_FIELD_FORMS.map((f) => ({ href: formFieldsListHref(f), label: CUSTOM_FIELD_FORM_LABELS[f] }))}
      />

      {!formOn ? (
        <Callout tone="warning" title="Extra questions are switched off on this form">
          The form shows its standard questions only, and nothing below is asked. Earlier answers stay on each record. Turn it on in{" "}
          <Link href="/admin/settings/modules" className="font-medium underline underline-offset-4">
            Settings, Modules
          </Link>{" "}
          (the form itself must be on too).
        </Callout>
      ) : null}

      <SectionCard
        title={`Questions on ${CUSTOM_FIELD_FORM_LABELS[form]} (${active.length} of ${limit})`}
        description={
          <>
            Shown in this order on{" "}
            <Link href={FORM_PAGES[form]} className="font-medium text-teal-strong underline-offset-4 hover:underline">
              {FORM_PAGES[form]}
            </Link>
            {translated ? ", in English, Hindi or Telugu (the page language; English when a translation is empty)." : " (an English page)."}
          </>
        }
        flush={active.length > 0}
      >
        {active.length ? (
          <ol className="divide-y" data-testid="form-fields-active">
            {active.map((field, index) => (
              <li key={field.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="w-6 text-sm tabular-nums text-muted-foreground">{index + 1}.</span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <Link href={`${formFieldsHref(form)}/${field.id}`} className="text-sm font-medium break-words text-foreground underline-offset-4 hover:underline">
                    {field.label}
                  </Link>
                  <FieldFacts field={field} translated={translated} />
                </div>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {index > 0 ? (
                      <ActionButton action={moveFieldAction.bind(null, { id: field.id, direction: "up" })} variant="ghost" icon={<ArrowUp aria-hidden="true" />}>
                        <span className="sr-only">Move {field.label} up</span>
                      </ActionButton>
                    ) : null}
                    {index < active.length - 1 ? (
                      <ActionButton action={moveFieldAction.bind(null, { id: field.id, direction: "down" })} variant="ghost" icon={<ArrowDown aria-hidden="true" />}>
                        <span className="sr-only">Move {field.label} down</span>
                      </ActionButton>
                    ) : null}
                    <ActionButton
                      action={archiveFieldAction.bind(null, { id: field.id })}
                      icon={<Archive aria-hidden="true" />}
                      confirm={{ title: "Archive this question?", description: "It leaves the form now. Earlier answers stay on each record, marked as no longer asked. You can restore it later.", confirmLabel: "Archive" }}
                    >
                      Archive
                    </ActionButton>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState
            variant="plain"
            title="No extra questions on this form"
            description="The form asks its standard questions only."
            primaryAction={canManage ? { label: "Add a question", href: addHref } : undefined}
          />
        )}
      </SectionCard>

      {canManage && !room ? (
        <Callout tone="info" title={`This form has the most questions allowed (${limit})`}>
          Archive a question, or raise the limit below, to add another.
        </Callout>
      ) : null}

      {archived.length ? (
        <SectionCard title="Archived questions" description="Not on the form any more. Their earlier answers stay on each record and in downloads." flush>
          <ul className="divide-y" data-testid="form-fields-archived">
            {archived.map((field) => (
              <li key={field.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <Link href={`${formFieldsHref(form)}/${field.id}`} className="text-sm font-medium break-words text-foreground underline-offset-4 hover:underline">
                    {field.label}
                  </Link>
                  <FieldFacts field={field} translated={translated} />
                </div>
                <StatusBadge tone="neutral">
                  Archived
                </StatusBadge>
                {canManage && room ? (
                  <ActionButton action={restoreFieldAction.bind(null, { id: field.id })} icon={<RotateCcw aria-hidden="true" />}>
                    Restore
                  </ActionButton>
                ) : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <SensitiveQuestionsNote />

      <SettingsGroupCard
        group="Form fields"
        title="Limit"
        description="Archived questions do not count."
        keys={["custom_fields.max_per_form"]}
        states={states}
        canEdit={canManage}
        currencies={[]}
        countries={[]}
      />
    </div>
  );
}
