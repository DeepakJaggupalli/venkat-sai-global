"use client";

import { useState } from "react";

import { FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { NOTICE_BODY_MAX, NOTICE_LINK_LABEL_MAX, NOTICE_TITLE_MAX, NOTICE_TRANSLATION_LOCALES, type NoticeKind, type NoticeTranslationLocale, type NoticeTranslations } from "@/db/schema/content";
import { NOTICE_KIND_HINTS, NOTICE_KIND_ICONS, NOTICE_KIND_LABELS, NOTICE_KIND_VALUES } from "@/modules/notices/labels";

const LANGUAGE = { hi: "Hindi", te: "Telugu" } as const satisfies Record<NoticeTranslationLocale, string>;

/** The stored notice values the announcement form starts from. */
export type NoticeFormValues = { kind: NoticeKind; translations: NoticeTranslations };

type Wording = { title: string; body: string; linkLabel: string };
type Errors = Record<string, string[] | undefined> | undefined;

function wordingOf(translations: NoticeTranslations, locale: NoticeTranslationLocale): Wording {
  const w = translations[locale];
  return { title: w?.title ?? "", body: w?.body ?? "", linkLabel: w?.linkLabel ?? "" };
}

/**
 * Notice board fields of the staff announcement form (shown while notices.board is on): the kind of notice and the
 * Hindi and Telugu wording typed by staff. Everything is posted as one `notice:json` field (src/modules/notices/schemas.ts).
 */
export function NoticeKindFields({ uid, kind: initialKind, translations, hasLink, disabled, fieldErrors }: NoticeFormValues & { uid: string; hasLink: boolean; disabled?: boolean; fieldErrors: Errors }) {
  const [kind, setKind] = useState<NoticeKind>(initialKind);
  const [wording, setWording] = useState<Record<NoticeTranslationLocale, Wording>>({ hi: wordingOf(translations, "hi"), te: wordingOf(translations, "te") });
  // Opened at first when wording exists; after a failed save, a language with errors opens too.
  const [startOpen] = useState(() => ({ hi: Boolean(translations.hi?.title), te: Boolean(translations.te?.title) }));
  const set = (locale: NoticeTranslationLocale, field: keyof Wording, value: string) => setWording((w) => ({ ...w, [locale]: { ...w[locale], [field]: value } }));
  // A link text without a link is not sent (the same rule as the English link text).
  const posted = (w: Wording): Wording => (hasLink ? w : { ...w, linkLabel: "" });

  return (
    <div className="space-y-4">
      <input type="hidden" name="notice:json" value={JSON.stringify({ kind, hi: posted(wording.hi), te: posted(wording.te) })} />
      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="text-sm font-medium">Type of notice</legend>
        <RadioGroup value={kind} onValueChange={(v) => setKind(v as NoticeKind)} className="grid gap-2 sm:grid-cols-2">
          {NOTICE_KIND_VALUES.map((k) => {
            const Icon = NOTICE_KIND_ICONS[k];
            return (
              <div key={k} className="flex items-start gap-2">
                <RadioGroupItem value={k} id={`${uid}-kind-${k}`} className="mt-0.5" aria-describedby={`${uid}-kind-${k}-hint`} />
                <div>
                  <Label htmlFor={`${uid}-kind-${k}`} className="font-normal">
                    <Icon aria-hidden className="size-4 text-muted-foreground" />
                    {NOTICE_KIND_LABELS[k]}
                  </Label>
                  <p id={`${uid}-kind-${k}-hint`} className="text-xs text-muted-foreground">
                    {NOTICE_KIND_HINTS[k]}
                  </p>
                </div>
              </div>
            );
          })}
        </RadioGroup>
      </fieldset>

      {NOTICE_TRANSLATION_LOCALES.map((locale) => {
        const w = wording[locale];
        const errorsOf = (field: keyof Wording) => fieldErrors?.[`notice.${locale}.${field}`];
        const hasErrors = Boolean(errorsOf("title") || errorsOf("body") || errorsOf("linkLabel"));
        return (
          <details key={locale} open={startOpen[locale] || hasErrors} className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">{LANGUAGE[locale]} wording (optional)</summary>
            <fieldset className="mt-3 space-y-3" disabled={disabled}>
              <legend className="sr-only">{LANGUAGE[locale]} wording</legend>
              <p className="text-xs text-muted-foreground">
                Typed by staff. Shown to visitors and workers reading in {LANGUAGE[locale]}; an empty field shows the English text. Ask a native speaker to check it before publishing.
              </p>
              <FormField label={`Title in ${LANGUAGE[locale]}`} errors={errorsOf("title")}>
                <Input lang={locale} maxLength={NOTICE_TITLE_MAX} value={w.title} onChange={(e) => set(locale, "title", e.target.value)} />
              </FormField>
              <FormField label={`Message in ${LANGUAGE[locale]}`} optional errors={errorsOf("body")}>
                <Textarea lang={locale} rows={3} maxLength={NOTICE_BODY_MAX} value={w.body} onChange={(e) => set(locale, "body", e.target.value)} />
              </FormField>
              {hasLink ? (
                <FormField label={`Link text in ${LANGUAGE[locale]}`} optional errors={errorsOf("linkLabel")}>
                  <Input lang={locale} maxLength={NOTICE_LINK_LABEL_MAX} value={w.linkLabel} onChange={(e) => set(locale, "linkLabel", e.target.value)} />
                </FormField>
              ) : null}
            </fieldset>
          </details>
        );
      })}
    </div>
  );
}
