"use client";

import { CheckCircle2, Download, ImageUp, Loader2, Send } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useRef, useState, useTransition, type ChangeEvent, type FormEvent, type ReactElement, type ReactNode } from "react";

import { Honeypot, SUBMIT_PILL } from "@/components/public/forms/form-parts";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormErrorAlert, FormField, fieldErrorsFor } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { OTHER_TRADE } from "@/modules/operations/cv-submission-schemas";
import {
  CV_EXPERIENCE_FIELDS,
  CV_EXPERIENCE_GROUPS,
  CV_PASSPORT_FIELDS,
  CV_PHOTO_ACCEPT,
  CV_PHOTO_MAX_BYTES,
  CV_TEXT_FIELDS,
  cvFileName,
  MARITAL_STATUS_OPTIONS,
  MAX_EXPERIENCE_ROWS,
  type CvFormValues,
  type CvTextField,
} from "@/modules/cv-maker/schemas";
import type { CvMakerLabels, CvMakerOption } from "@/modules/cv-maker/types";

import { ExperienceRows, withNumber } from "./experience-rows";

const INPUT = "h-11 text-base";
const SELECT =
  "h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const LINK = "font-medium text-teal-strong underline underline-offset-4";

const REQUIRED: readonly CvTextField[] = ["postAppliedFor", "name", "contactPhone"];
const MAX_LENGTH: Record<CvTextField, number> = {
  postAppliedFor: 120,
  name: 120,
  fatherName: 120,
  dateOfBirth: 10,
  maritalStatus: 30,
  nationality: 60,
  religion: 60,
  languages: 200,
  educationQualification: 200,
  technicalQualification: 300,
  contactPhone: 20,
  alternatePhone: 20,
  email: 254,
  permanentAddress: 500,
};
const ABOUT: readonly CvTextField[] = ["name", "fatherName", "dateOfBirth", "maritalStatus", "nationality", "religion", "languages", "educationQualification", "technicalQualification"];
const CONTACT: readonly CvTextField[] = ["contactPhone", "alternatePhone", "email", "permanentAddress"];

export type CvMakerSendProps = { action: string; trades: CvMakerOption[]; countries: CvMakerOption[]; statusHref: string | null; privacyHref: string };
export type CvMakerPhotoProps = { mode: "upload" } | { mode: "profile"; hasPhoto: boolean; profileHref: string };

function Section({ title, children, hint }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 border-t border-border pt-6 first-of-type:border-t-0 first-of-type:pt-0">
      <legend className="font-heading text-lg font-semibold text-foreground">{title}</legend>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      {children}
    </fieldset>
  );
}

/**
 * The free CV maker form (public /tools/cv-maker and People Portal /talent/cv-maker): post applied for, about you,
 * contact, passport (optional), experience abroad and in India, photo (optional), declaration, then "Download PDF".
 * The PDF is made on the server in the office layout and downloaded; nothing is stored. Below, optionally, "Send this
 * CV to the office" (trade, preferred country, consent) or, in the People Portal, "Use as my profile CV" after a
 * confirmation. Without JavaScript the form posts to the PDF address and the browser downloads the file.
 */
export function CvMakerForm({
  labels,
  initial,
  pdfAction,
  send = null,
  photo = null,
  onSave = null,
}: {
  labels: CvMakerLabels;
  initial: CvFormValues;
  pdfAction: string;
  send?: CvMakerSendProps | null;
  photo?: CvMakerPhotoProps | null;
  /** People Portal: makes the PDF the profile CV (Server Action); null hides the button. */
  onSave?: ((formData: FormData) => Promise<ActionResult>) | null;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const consentId = useId();
  const [state, setState] = useState<ActionState<unknown>>(null);
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [trade, setTrade] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [pendingIntent, setPendingIntent] = useState<"pdf" | "send" | null>(null);

  const fieldLabels = useMemo(() => {
    const map: Record<string, string> = { photo: labels.photo.label, trade: labels.send.trade, tradeOther: labels.send.tradeOther, preferredCountryCode: labels.send.country, consentToContact: labels.send.title };
    for (const k of CV_TEXT_FIELDS) map[k] = labels.fields[k];
    for (const k of CV_PASSPORT_FIELDS) map[`passport.${k}`] = labels.passport[k];
    map["declaration.place"] = labels.declaration.place;
    for (const group of CV_EXPERIENCE_GROUPS) {
      const legend = group === "abroadExperience" ? labels.sections.abroad : labels.sections.india;
      for (let i = 0; i < MAX_EXPERIENCE_ROWS; i += 1) {
        for (const field of CV_EXPERIENCE_FIELDS) map[`${group}.${i}.${field}`] = `${legend}, ${withNumber(labels.row.title, i + 1)}, ${labels.row[field]}`;
      }
    }
    return map;
  }, [labels]);

  const consentErrors = fieldErrorsFor(state, "consentToContact");
  const photoErrors = photoError ? [photoError] : fieldErrorsFor(state, "photo");

  const onPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    setPhotoFile(chosen);
    setPhotoError(chosen && chosen.size > CV_PHOTO_MAX_BYTES ? labels.photo.tooLarge : null);
  };
  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoError(null);
    if (photoInput.current) photoInput.current.value = "";
  };

  const download = async (response: Response, data: FormData) => {
    const blob = await response.blob();
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = cvFileName(String(data.get("name") ?? ""));
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (photoError) {
      photoInput.current?.focus();
      return;
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = submitter?.dataset.intent === "send" && send ? "send" : "pdf";
    const data = new FormData(event.currentTarget);
    setNotice("");
    setPendingIntent(intent);
    startTransition(async () => {
      try {
        const response = await fetch(intent === "send" && send ? send.action : pdfAction, { method: "POST", body: data, headers: { Accept: "application/json" } });
        const type = response.headers.get("content-type") ?? "";
        if (intent === "pdf" && response.ok && type.includes("application/pdf")) {
          await download(response, data);
          setState(null);
          setNotice(labels.download.done);
          return;
        }
        const result = (await response.json().catch(() => null)) as ActionResult<{ code: string | null }> | null;
        if (result?.ok) {
          setState(null);
          setSent(result.data?.code ?? "");
          return;
        }
        setState(result ?? { ok: false, error: labels.errors.server });
      } catch {
        setState({ ok: false, error: labels.errors.network });
      } finally {
        setPendingIntent(null);
      }
    });
  };

  const save = async (): Promise<ActionResult> => {
    if (!onSave || !formRef.current) return { ok: false, error: labels.errors.server };
    const result = await onSave(new FormData(formRef.current));
    setState(result.ok ? null : result);
    return result;
  };

  const textField = (k: CvTextField) => {
    const common = { maxLength: MAX_LENGTH[k], defaultValue: initial[k], className: INPUT };
    let control: ReactElement<Record<string, unknown>>;
    if (k === "dateOfBirth") control = <Input type="date" defaultValue={initial[k]} autoComplete="bday" className={INPUT} />;
    else if (k === "maritalStatus")
      control = (
        <select className={SELECT} defaultValue={initial[k]}>
          <option value="">{labels.maritalChoose}</option>
          {MARITAL_STATUS_OPTIONS.map((v) => (
            <option key={v} value={v}>
              {labels.marital[v] ?? v}
            </option>
          ))}
        </select>
      );
    else if (k === "permanentAddress") control = <Textarea rows={3} maxLength={MAX_LENGTH[k]} defaultValue={initial[k]} autoComplete="street-address" className="text-base" />;
    else if (k === "contactPhone" || k === "alternatePhone") control = <Input type="tel" inputMode="tel" autoComplete={k === "contactPhone" ? "tel" : "off"} {...common} />;
    else if (k === "email") control = <Input type="email" inputMode="email" autoComplete="email" spellCheck={false} {...common} />;
    else control = <Input autoComplete={k === "name" ? "name" : "off"} {...common} />;
    return (
      <FormField key={k} label={labels.fields[k]} name={k} required={REQUIRED.includes(k)} hint={labels.hints[k]} state={state} className={k === "permanentAddress" ? "sm:col-span-2" : undefined}>
        {control}
      </FormField>
    );
  };

  return (
    <form
      ref={formRef}
      action={pdfAction}
      method="post"
      encType="multipart/form-data"
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="cv-maker-heading"
      className="relative space-y-6 rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-8"
      data-testid="cv-maker-form"
    >
      <div className="space-y-2">
        <h2 id="cv-maker-heading" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
          {labels.formTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{labels.intro}</p>
        <p className="text-sm font-medium text-foreground">{labels.englishNote}</p>
        <p className="text-sm text-muted-foreground">{labels.requiredNote}</p>
      </div>
      <FormErrorAlert state={state} title={labels.errors.summaryTitle} fieldLabels={fieldLabels} />
      {send ? <Honeypot /> : null}

      <Section title={labels.sections.post}>{textField("postAppliedFor")}</Section>

      <Section title={labels.sections.about}>
        <div className="grid gap-4 sm:grid-cols-2">{ABOUT.map(textField)}</div>
      </Section>

      <Section title={labels.sections.contact}>
        <div className="grid gap-4 sm:grid-cols-2">{CONTACT.map(textField)}</div>
      </Section>

      <Section title={labels.sections.passport} hint={labels.passportHint}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={labels.passport.number} name="passport.number" state={state}>
            <Input autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={14} defaultValue={initial.passport.number} className={cn(INPUT, "uppercase")} />
          </FormField>
          <FormField label={labels.passport.placeOfIssue} name="passport.placeOfIssue" state={state}>
            <Input maxLength={80} defaultValue={initial.passport.placeOfIssue} className={INPUT} />
          </FormField>
          <FormField label={labels.passport.dateOfIssue} name="passport.dateOfIssue" state={state}>
            <Input type="date" defaultValue={initial.passport.dateOfIssue} className={INPUT} />
          </FormField>
          <FormField label={labels.passport.dateOfExpiry} name="passport.dateOfExpiry" state={state}>
            <Input type="date" defaultValue={initial.passport.dateOfExpiry} className={INPUT} />
          </FormField>
        </div>
      </Section>

      <div className="border-t border-border pt-6">
        <ExperienceRows group="abroadExperience" legend={labels.sections.abroad} hint={labels.experienceHint} labels={labels.row} initial={initial.abroadExperience} state={state} onRowsChange={() => setState(null)} />
      </div>
      <div className="border-t border-border pt-6">
        <ExperienceRows group="indiaExperience" legend={labels.sections.india} hint={labels.experienceHint} labels={labels.row} initial={initial.indiaExperience} state={state} onRowsChange={() => setState(null)} />
      </div>

      {photo ? (
        <Section title={labels.sections.photo}>
          {photo.mode === "upload" ? (
            <FormField label={labels.photo.label} name="photo" errors={photoErrors} hint={labels.photo.hint}>
              {(control) => (
                <div className="space-y-2">
                  <label
                    htmlFor={control.id}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-border bg-surface-subtle px-4 py-3 text-base font-semibold text-foreground focus-within:ring-3 focus-within:ring-ring/50",
                      photoErrors?.length ? "border-destructive" : null,
                    )}
                  >
                    <ImageUp aria-hidden="true" className="size-5 shrink-0" />
                    <span className="min-w-0 break-all">{photoFile ? photoFile.name : labels.photo.label}</span>
                  </label>
                  <input {...control} ref={photoInput} type="file" accept={CV_PHOTO_ACCEPT} onChange={onPhoto} className="sr-only" />
                  {photoFile ? (
                    <button type="button" onClick={clearPhoto} className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-foreground underline underline-offset-4">
                      {labels.photo.remove}
                    </button>
                  ) : null}
                </div>
              )}
            </FormField>
          ) : photo.hasPhoto ? (
            <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
              <input type="checkbox" name="useProfilePhoto" value="true" defaultChecked className="size-5 shrink-0 rounded border-input accent-[var(--brand-navy)]" />
              {labels.photo.useProfile}
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">
              {labels.photo.noProfilePhoto}{" "}
              <Link href={photo.profileHref} className={LINK}>
                {labels.photo.profileLink}
              </Link>
            </p>
          )}
        </Section>
      ) : null}

      <Section title={labels.sections.declaration}>
        <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
          <input type="checkbox" name="declaration.include" value="true" defaultChecked className="size-5 shrink-0 rounded border-input accent-[var(--brand-navy)]" />
          {labels.declaration.include}
        </label>
        <FormField label={labels.declaration.place} name="declaration.place" state={state}>
          <Input maxLength={80} defaultValue={initial.declarationPlace} className={cn(INPUT, "sm:max-w-sm")} />
        </FormField>
      </Section>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <Button type="submit" data-intent="pdf" disabled={pending} className={SUBMIT_PILL}>
          {pending && pendingIntent === "pdf" ? <Loader2 aria-hidden="true" className="size-5 animate-spin" /> : <Download aria-hidden="true" className="size-5" />}
          {pending && pendingIntent === "pdf" ? labels.download.pending : labels.download.button}
        </Button>
        {onSave ? (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="outline" disabled={pending} className="min-h-12 rounded-full px-6 text-base">
                {labels.save.button}
              </Button>
            }
            title={labels.save.confirmTitle}
            description={labels.save.confirmText}
            confirmLabel={labels.save.confirm}
            cancelLabel={labels.save.cancel}
            pendingLabel={labels.save.pending}
            onConfirm={save}
          />
        ) : null}
      </div>
      <p aria-live="polite" className="text-sm font-medium text-success-strong">
        {notice}
      </p>

      {send ? (
        <section aria-labelledby="cv-maker-send-heading" className="space-y-4 rounded-xl border border-border bg-surface-subtle p-5" data-testid="cv-maker-send">
          <h2 id="cv-maker-send-heading" className="font-heading text-lg font-semibold text-foreground">
            {labels.send.title}
          </h2>
          {sent !== null ? (
            <div role="status" className="flex items-start gap-3 rounded-xl border border-border bg-white p-4">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-strong" />
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-foreground">{labels.send.sentTitle}</p>
                {sent ? <p className="text-foreground">{labels.send.sentText.replace("{code}", sent)}</p> : null}
                {sent && send.statusHref ? (
                  <Link href={send.statusHref} className={LINK}>
                    {labels.send.statusLink}
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{labels.send.intro}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={labels.send.trade} name="trade" state={state}>
                  <select className={SELECT} value={trade} onChange={(e) => setTrade(e.target.value)}>
                    <option value="">{labels.send.chooseTrade}</option>
                    {send.trades.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                    <option value={OTHER_TRADE}>{labels.send.otherTrade}</option>
                  </select>
                </FormField>
                {trade === OTHER_TRADE ? (
                  <FormField label={labels.send.tradeOther} name="tradeOther" state={state}>
                    <Input maxLength={120} className={INPUT} />
                  </FormField>
                ) : null}
                <FormField label={labels.send.country} name="preferredCountryCode" state={state}>
                  <select className={SELECT} defaultValue="">
                    <option value="">{labels.send.anyCountry}</option>
                    {send.countries.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
              <div data-field-name="consentToContact">
                <div className="flex items-start gap-3">
                  <input
                    id={consentId}
                    type="checkbox"
                    name="consentToContact"
                    value="true"
                    aria-invalid={consentErrors?.length ? true : undefined}
                    aria-describedby={consentErrors?.length ? `${consentId}-error` : undefined}
                    className="mt-0.5 size-5 shrink-0 rounded border-input accent-[var(--brand-navy)]"
                  />
                  <label htmlFor={consentId} className="text-sm leading-relaxed text-foreground">
                    {labels.send.consent}{" "}
                    <Link href={send.privacyHref} className={LINK}>
                      {labels.send.privacyLink}
                    </Link>
                  </label>
                </div>
                {consentErrors?.length ? (
                  <p id={`${consentId}-error`} className="mt-2 text-sm font-medium text-danger-strong">
                    {consentErrors[0]}
                  </p>
                ) : null}
              </div>
              <Button type="submit" variant="outline" data-intent="send" formAction={send.action} disabled={pending} className="min-h-12 rounded-full px-6 text-base">
                {pending && pendingIntent === "send" ? <Loader2 aria-hidden="true" className="size-5 animate-spin" /> : <Send aria-hidden="true" className="size-5" />}
                {pending && pendingIntent === "send" ? labels.send.pending : labels.send.button}
              </Button>
              <p className="text-sm text-muted-foreground">{labels.send.free}</p>
            </>
          )}
        </section>
      ) : null}
    </form>
  );
}
