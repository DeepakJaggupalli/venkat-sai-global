"use client";

import { useActionState, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton } from "@/components/shared/form";
import { fieldErrorsFor } from "@/components/shared/form/action-result";
import { SimpleSelect } from "@/components/shared/selects";
import { StatusBadge } from "@/components/shared/status-badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import type { WhatsappBatchValues, WhatsappExclusionReason, WhatsappLanguage } from "@/db/schema/whatsapp-messages";
import { createBatchAction } from "@/modules/whatsapp-batches/actions";
import type { NewBatchData, NewBatchPerson, NewBatchTemplate } from "@/modules/whatsapp-batches/queries";
import {
  batchValuesUsed,
  defaultBatchTitle,
  exclusionFor,
  excludedText,
  LANGUAGE_LABELS,
  LANGUAGE_VALUES,
  LINK_MAX,
  NOTE_MAX,
  PLACEHOLDERS,
  PREVIEW_STAND_INS,
  PURPOSE_HINTS,
  PURPOSE_LABELS,
  PURPOSE_TONE,
  STANDARD_TRANSLATION_NOTE,
  TITLE_MAX,
  VALUE_MAX,
  type BatchPlaceholder,
  type FixedValues,
  type PersonValues,
} from "@/modules/whatsapp-batches/rules";

import { MessagePreview } from "./message-preview";
import { PeopleChecklist } from "./people-checklist";

const FIELD_LABELS: Record<string, string> = {
  people: "People",
  template: "Template",
  language: "Message language",
  title: "Batch title",
  ...Object.fromEntries(Object.entries(PLACEHOLDERS).map(([key, p]) => [key, p.label])),
};

/** Person values for the preview: the first ticked person, or stand-ins. Person links are always stand-ins. */
function previewPerson(person: NewBatchPerson | undefined, passLinks: boolean): PersonValues {
  if (!person) return { name: PREVIEW_STAND_INS.name, trade: PREVIEW_STAND_INS.trade, ref: PREVIEW_STAND_INS.ref };
  return {
    name: person.firstName,
    trade: person.trade ?? undefined,
    ref: person.ref ?? undefined,
    upload_link: person.kind === "cv" ? PREVIEW_STAND_INS.upload_link : undefined,
    pass_link: person.kind === "booking" && passLinks ? PREVIEW_STAND_INS.pass_link : undefined,
  };
}

/** Why each person is left out with this template (people who can get it are not in the map). */
function exclusionsFor(people: NewBatchPerson[], template: NewBatchTemplate | undefined): Map<string, WhatsappExclusionReason> {
  const out = new Map<string, WhatsappExclusionReason>();
  if (!template) return out;
  for (const p of people) {
    const reason = exclusionFor(p.flags, { ref: template.ref, purpose: template.purpose });
    if (reason) out.set(p.key, reason);
  }
  return out;
}

/** The first `max` people the template can go to (the default ticks). */
function firstEligible(people: NewBatchPerson[], exclusions: ReadonlyMap<string, WhatsappExclusionReason>, max: number): Set<string> {
  return new Set(
    people
      .filter((p) => !exclusions.has(p.key))
      .slice(0, max)
      .map((p) => p.key),
  );
}

/**
 * New batch: tick people, choose a template and its language, fill the values the template needs and check the
 * preview. The server reloads the source and applies the same exclusions again; nothing here is trusted beyond the
 * choice of people.
 */
export function NewBatchForm({ data }: { data: NewBatchData }) {
  const [state, formAction] = useActionState(createBatchAction, null);
  const [templateRef, setTemplateRef] = useState<string>(data.suggestedTemplate ?? data.templates[0]?.ref ?? "");
  const [languageChoice, setLanguageChoice] = useState<WhatsappLanguage>("en");
  const [edited, setEdited] = useState<Partial<Record<BatchPlaceholder, string>>>({});
  const [picked, setPicked] = useState<{ touched: boolean; keys: Set<string> }>({ touched: false, keys: new Set() });
  const [title, setTitle] = useState<string | null>(null);

  const template = data.templates.find((t) => t.ref === templateRef);
  const languages = LANGUAGE_VALUES.filter((l) => Boolean(template?.bodies[l]));
  const language = languages.includes(languageChoice) ? languageChoice : (languages[0] ?? "en");
  const body = template?.bodies[language] ?? "";
  const used = batchValuesUsed(body);

  const exclusions = exclusionsFor(data.people, template);

  const ticked = picked.touched ? picked.keys : firstEligible(data.people, exclusions, data.maxRecipients);
  const chosen = data.people.filter((p) => ticked.has(p.key) && !exclusions.has(p.key));
  const excludedCounts: Partial<Record<WhatsappExclusionReason, number>> = {};
  for (const reason of exclusions.values()) excludedCounts[reason] = (excludedCounts[reason] ?? 0) + 1;
  const leftOut = excludedText(excludedCounts);

  const valueOf = (key: BatchPlaceholder): string => edited[key] ?? data.prefill[language][key] ?? "";
  const sharedValues: WhatsappBatchValues = Object.fromEntries(used.map((k) => [k, valueOf(k)]));
  const firstPerson = chosen[0];
  const fixed: FixedValues = {
    office_phone: data.fixed.office_phone,
    status_link: !firstPerson || firstPerson.kind === "cv" ? data.fixed.status_link : undefined,
  };
  const batchTitle = title ?? defaultBatchTitle(template?.title ?? "", data.source.short, data.today);
  const tooMany = chosen.length > data.maxRecipients;

  const setTicked = (keys: Set<string>) => setPicked({ touched: true, keys });

  return (
    <form action={formAction} noValidate className="space-y-6" data-testid="whatsapp-new-batch-form">
      <FormErrorAlert state={state} fieldLabels={FIELD_LABELS} />
      <input type="hidden" name="from:json" value={JSON.stringify(data.from)} />
      {chosen.map((p) => (
        <input key={p.key} type="hidden" name="people[]" value={p.key} />
      ))}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="min-w-0 space-y-6">
          <PeopleChecklist
            people={data.people}
            exclusions={exclusions}
            ticked={ticked}
            max={data.maxRecipients}
            error={fieldErrorsFor(state, "people")?.[0]}
            onToggle={(key, on) => {
              const next = new Set(ticked);
              if (on) next.add(key);
              else next.delete(key);
              setTicked(next);
            }}
            onSelectAll={() => setTicked(firstEligible(data.people, exclusions, data.maxRecipients))}
            onSelectNone={() => setTicked(new Set())}
          />
          {leftOut ? (
            <p className="text-sm text-muted-foreground" data-testid="whatsapp-left-out">
              Left out with this template: {leftOut}.
            </p>
          ) : null}
        </div>

        <div className="min-w-0 space-y-5">
          <FormField label="Template" name="template" required state={state} hint={template ? PURPOSE_HINTS[template.purpose] : undefined}>
            {(field) => (
              <div className="flex flex-wrap items-center gap-2">
                <SimpleSelect
                  {...field}
                  className="min-w-0 flex-1"
                  value={templateRef}
                  onValueChange={(ref) => {
                    setTemplateRef(ref);
                    setEdited({});
                  }}
                  options={data.templates.map((t) => ({ value: t.ref, label: t.title, description: `${t.standard ? "Standard" : "Our template"} · ${PURPOSE_LABELS[t.purpose]}` }))}
                  placeholder="Choose a template"
                />
                {template ? (
                  <StatusBadge size="sm" tone={PURPOSE_TONE[template.purpose]}>
                    {PURPOSE_LABELS[template.purpose]}
                  </StatusBadge>
                ) : null}
              </div>
            )}
          </FormField>

          <fieldset className="space-y-2" data-field-name="language" aria-describedby={template?.standard ? "language-note" : undefined}>
            <legend className="text-sm font-medium">Message language</legend>
            <RadioGroup name="language" value={language} onValueChange={(v) => setLanguageChoice(v as WhatsappLanguage)} className="flex flex-wrap gap-4">
              {LANGUAGE_VALUES.map((l) => {
                const has = languages.includes(l);
                return (
                  <div key={l} className="flex items-center gap-2">
                    <RadioGroupItem id={`language-${l}`} value={l} disabled={!has} />
                    <Label htmlFor={`language-${l}`} className="font-normal">
                      {LANGUAGE_LABELS[l]}
                      {has ? null : <span className="text-muted-foreground"> (no text)</span>}
                    </Label>
                  </div>
                );
              })}
            </RadioGroup>
            {template?.standard ? (
              <p id="language-note" className="text-sm text-muted-foreground">
                {STANDARD_TRANSLATION_NOTE}
              </p>
            ) : null}
            {fieldErrorsFor(state, "language")?.[0] ? <p className="text-sm text-destructive">{fieldErrorsFor(state, "language")?.[0]}</p> : null}
          </fieldset>

          {used.map((key) => (
            <FormField key={key} label={PLACEHOLDERS[key].label} name={key} required state={state} hint={PLACEHOLDERS[key].hint}>
              {key === "note" ? (
                <Textarea rows={3} maxLength={NOTE_MAX} value={valueOf(key)} onChange={(e) => setEdited((prev) => ({ ...prev, [key]: e.target.value }))} />
              ) : (
                <Input
                  type={key === "link" ? "url" : "text"}
                  inputMode={key === "link" ? "url" : undefined}
                  maxLength={key === "link" ? LINK_MAX : VALUE_MAX}
                  value={valueOf(key)}
                  onChange={(e) => setEdited((prev) => ({ ...prev, [key]: e.target.value }))}
                />
              )}
            </FormField>
          ))}

          <FormField label="Batch title" name="title" required state={state} hint="Only staff see this.">
            <Input maxLength={TITLE_MAX} value={batchTitle} onChange={(e) => setTitle(e.target.value)} />
          </FormField>

          {template ? (
            <MessagePreview
              body={body}
              values={sharedValues}
              person={previewPerson(firstPerson, data.passLinks)}
              fixed={fixed}
              stopLine={template.purpose === "job_alert" ? data.stopLines[language] : null}
              label={firstPerson ? `Preview for ${firstPerson.firstName || firstPerson.name}` : "Preview"}
            />
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pendingLabel="Creating…" disabled={!template || !chosen.length || tooMany}>
              Create batch
            </SubmitButton>
            <p className="text-sm text-muted-foreground">
              {chosen.length} of {data.maxRecipients} people
            </p>
          </div>
        </div>
      </div>
    </form>
  );
}
