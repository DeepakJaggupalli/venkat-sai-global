"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { Callout } from "@/components/shared/callout";
import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { SectionCard } from "@/components/shared/section-card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import type { WhatsappBuiltInTemplate, WhatsappLanguage, WhatsappTemplatePurpose } from "@/db/schema/whatsapp-messages";
import type { ActionState } from "@/lib/actions";
import { saveOwnTemplateAction, saveStandardTemplateAction } from "@/modules/whatsapp-batches/actions";
import type { TemplateBodies } from "@/modules/whatsapp-batches/templates";
import {
  BATCH_PLACEHOLDERS,
  BODY_MAX,
  LANGUAGE_LABELS,
  LANGUAGE_VALUES,
  PLACEHOLDER_KEYS,
  PLACEHOLDERS,
  PREVIEW_STAND_INS,
  PURPOSE_HINTS,
  PURPOSE_LABELS,
  PURPOSE_VALUES,
  TEMPLATE_TITLE_MAX,
  TEMPLATES_PATH,
  type BatchPlaceholder,
  type TemplateRef,
} from "@/modules/whatsapp-batches/rules";

import { MessagePreview } from "./message-preview";

const BODY_FIELD = { en: "bodyEn", hi: "bodyHi", te: "bodyTe" } as const satisfies Record<WhatsappLanguage, string>;

/** Batch values in the preview read "[job]", "[date]"…: no made-up examples. */
const BATCH_STAND_INS = Object.fromEntries(BATCH_PLACEHOLDERS.map((k) => [k, `[${PLACEHOLDERS[k].label.toLowerCase()}]`])) as Record<BatchPlaceholder, string>;

export type TemplateFormProps =
  | { kind: "own"; template?: { id: string; title: string; purpose: WhatsappTemplatePurpose; bodies: TemplateBodies }; stopLines: Record<WhatsappLanguage, string> }
  | {
      kind: "standard";
      template: { key: WhatsappBuiltInTemplate; purpose: WhatsappTemplatePurpose; bodies: TemplateBodies; standardBodies: TemplateBodies; reworded: WhatsappLanguage[] };
      stopLines: Record<WhatsappLanguage, string>;
    };

/**
 * Write or reword a template in English, Hindi and Telugu. Our own templates need English; a blank Hindi or Telugu
 * text means the template is not offered in that language. Standard templates can go back to the standard wording
 * per language. The preview uses stand-ins such as "[first name]".
 */
export function TemplateForm(props: TemplateFormProps) {
  const router = useRouter();
  const action = props.kind === "own" ? saveOwnTemplateAction : saveStandardTemplateAction;
  const [state, formAction] = useActionState<ActionState<{ ref: TemplateRef }>, FormData>(action, null);
  useActionToast(state, { onSuccess: () => router.push(TEMPLATES_PATH) });

  const standard = props.kind === "standard" ? props.template : null;
  const own = props.kind === "own" ? props.template : undefined;
  const [texts, setTexts] = useState<Record<WhatsappLanguage, string>>(() => {
    const bodies = standard?.bodies ?? own?.bodies;
    return { en: bodies?.en ?? "", hi: bodies?.hi ?? "", te: bodies?.te ?? "" };
  });
  const [useStandard, setUseStandard] = useState<Record<WhatsappLanguage, boolean>>(() => ({
    en: Boolean(standard && !standard.reworded.includes("en")),
    hi: Boolean(standard && !standard.reworded.includes("hi")),
    te: Boolean(standard && !standard.reworded.includes("te")),
  }));
  // Controlled like the texts: React resets uncontrolled fields after every action, so a refused save would empty it.
  const [title, setTitle] = useState(own?.title ?? "");
  const [purpose, setPurpose] = useState<WhatsappTemplatePurpose>(standard?.purpose ?? own?.purpose ?? "update");
  const [previewLanguage, setPreviewLanguage] = useState<WhatsappLanguage>("en");

  const textOf = (l: WhatsappLanguage): string => (standard && useStandard[l] ? (standard.standardBodies[l] ?? "") : texts[l]);
  const previewBody = textOf(previewLanguage);

  return (
    <form action={formAction} noValidate className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]" data-testid="whatsapp-template-form">
      <div className="min-w-0 space-y-5">
        <FormErrorAlert state={state} fieldLabels={{ title: "Title", purpose: "What it is for", bodyEn: "English text", bodyHi: "Hindi text", bodyTe: "Telugu text" }} />
        <Callout tone="warning" title="Before you write">
          Never ask workers for money for a job. Never promise a visa, a salary or a job.
        </Callout>
        {standard ? <input type="hidden" name="key" value={standard.key} /> : null}
        {own ? <input type="hidden" name="id" value={own.id} /> : null}
        {props.kind === "own" ? (
          <>
            <FormField label="Title" name="title" required state={state} hint="Staff see this when they choose a template.">
              <Input maxLength={TEMPLATE_TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} />
            </FormField>
            <fieldset className="space-y-2" data-field-name="purpose">
              <legend className="text-sm font-medium">What it is for</legend>
              <RadioGroup name="purpose" value={purpose} onValueChange={(v) => setPurpose(v as WhatsappTemplatePurpose)}>
                {PURPOSE_VALUES.map((p) => (
                  <div key={p} className="flex items-start gap-2">
                    <RadioGroupItem id={`purpose-${p}`} value={p} className="mt-0.5" />
                    <Label htmlFor={`purpose-${p}`} className="grid gap-0.5 font-normal">
                      <span className="font-medium">{PURPOSE_LABELS[p]}</span>
                      <span className="text-xs text-muted-foreground">{PURPOSE_HINTS[p]}</span>
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>
          </>
        ) : null}

        {LANGUAGE_VALUES.map((l) => {
          const locked = Boolean(standard && useStandard[l]);
          const value = textOf(l);
          const required = props.kind === "own" && l === "en";
          return (
            <div key={l} className="space-y-2">
              <FormField
                label={`${LANGUAGE_LABELS[l]} text`}
                name={BODY_FIELD[l]}
                required={required}
                optional={!required && props.kind === "own"}
                state={state}
                hint={props.kind === "own" && l !== "en" ? "Leave blank if you do not have a checked translation: the template is then not offered in this language." : undefined}
              >
                {(field) => (
                  <Textarea
                    {...field}
                    name={locked ? undefined : BODY_FIELD[l]}
                    lang={l}
                    rows={7}
                    maxLength={BODY_MAX}
                    readOnly={locked}
                    value={value}
                    onChange={(e) => setTexts((prev) => ({ ...prev, [l]: e.target.value }))}
                  />
                )}
              </FormField>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {standard ? (
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`standard-${l}`}
                      checked={useStandard[l]}
                      onCheckedChange={(v) => {
                        const on = v === true;
                        setUseStandard((prev) => ({ ...prev, [l]: on }));
                        if (!on && !texts[l]) setTexts((prev) => ({ ...prev, [l]: standard.standardBodies[l] ?? "" }));
                      }}
                    />
                    <Label htmlFor={`standard-${l}`} className="font-normal">
                      Use the standard wording
                    </Label>
                  </div>
                ) : (
                  <span />
                )}
                <p className="text-xs text-muted-foreground tabular-nums">
                  {value.length} / {BODY_MAX}
                </p>
              </div>
            </div>
          );
        })}

        <SubmitButton pendingLabel="Saving…">Save template</SubmitButton>
      </div>

      <div className="min-w-0 space-y-5">
        <SectionCard title="Preview" headingLevel="h2">
          <div className="space-y-3">
            <RadioGroup value={previewLanguage} onValueChange={(v) => setPreviewLanguage(v as WhatsappLanguage)} className="flex flex-wrap gap-4" aria-label="Preview language">
              {LANGUAGE_VALUES.map((l) => (
                <div key={l} className="flex items-center gap-2">
                  <RadioGroupItem id={`preview-${l}`} value={l} />
                  <Label htmlFor={`preview-${l}`} className="font-normal">
                    {LANGUAGE_LABELS[l]}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            {previewBody ? (
              <MessagePreview
                label={`${LANGUAGE_LABELS[previewLanguage]} preview`}
                body={previewBody}
                values={BATCH_STAND_INS}
                person={{ name: PREVIEW_STAND_INS.name, trade: PREVIEW_STAND_INS.trade, ref: PREVIEW_STAND_INS.ref, upload_link: PREVIEW_STAND_INS.upload_link, pass_link: PREVIEW_STAND_INS.pass_link }}
                fixed={{ office_phone: PREVIEW_STAND_INS.office_phone, status_link: PREVIEW_STAND_INS.status_link }}
                stopLine={purpose === "job_alert" ? props.stopLines[previewLanguage] : null}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No {LANGUAGE_LABELS[previewLanguage]} text: the template is not offered in this language.</p>
            )}
          </div>
        </SectionCard>
        <SectionCard title="Placeholders" description="Type them with their braces. A line whose placeholder has no value for a person is left out of that person's message." headingLevel="h2">
          <dl className="space-y-2.5 text-sm">
            {PLACEHOLDER_KEYS.map((key) => (
              <div key={key}>
                <dt>
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">{`{${key}}`}</code> {PLACEHOLDERS[key].label}
                </dt>
                <dd className="text-xs text-muted-foreground">{PLACEHOLDERS[key].hint}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
      </div>
    </form>
  );
}
