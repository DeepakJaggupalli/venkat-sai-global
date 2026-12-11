"use client";

import { CircleCheck, ExternalLink, FileUp, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";

import { shrinkImageIfNeeded } from "@/components/documents/shrink-image";
import { formatLabel } from "@/components/messages/labels";
import { Honeypot, SUBMIT_PILL } from "@/components/public/forms/form-parts";
import { FormErrorAlert, FormField } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { Locale } from "@/i18n/config";
import type { ActionResult, ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { MONEY_REPORT_KIND } from "@/modules/partner-trust/rules";
import type { ReporterPartnerOption } from "@/modules/partner-trust/types";
import { VERIFY_STAFF_REPORT_PATH } from "@/modules/staff-check/links";
import { isEvidenceType, REPORT_EVIDENCE_ACCEPT, REPORT_EVIDENCE_MAX_BYTES, type FraudReportKind } from "@/modules/staff-check/rules";
import type { FraudReportResult } from "@/modules/staff-check/types";

import { useReportPrefill } from "./prefill-context";

export type ReportFormLabels = {
  kindLegend: string;
  kinds: { value: FraudReportKind; label: string }[];
  paidLegend: string;
  paidYes: string;
  paidNo: string;
  suspect: string;
  suspectHint: string;
  /** "Which partner?" select (signed-in reporters with partners that submitted them, partner kind chosen). */
  partner: string;
  partnerHint: string;
  partnerNone: string;
  details: string;
  detailsHint: string;
  evidence: string;
  evidenceHint: string;
  removeFile: string;
  contactTitle: string;
  contactHint: string;
  name: string;
  phone: string;
  email: string;
  consent: string;
  signedIn: string;
  privacy: string;
  optional: string;
  submit: string;
  sending: string;
  sent: { title: string; code: string; next: string; paidTitle: string; paidBody: string; cyberLink: string; external: string; another: string };
  errors: {
    title: string;
    kind: string;
    paid: string;
    details: string;
    tooLong: string;
    phone: string;
    email: string;
    consent: string;
    evidence: string;
    partner: string;
    tooMany: string;
    invalid: string;
    off: string;
    generic: string;
    network: string;
  };
};

/** Official Government of India portal (help.cyberLink on /safe-recruitment). */
const CYBERCRIME_URL = "https://cybercrime.gov.in/";

const SELECT_CLASS =
  "h-12 w-full rounded-md border border-input bg-white px-3 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-invalid:border-destructive";

const CHOICE =
  "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-4 py-3 text-base font-medium text-foreground has-checked:border-foreground has-checked:bg-surface-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

type Done = { result: FraudReportResult; paid: boolean; nonce: number };

/** The server's answer in the page language: field names and known codes map to translations. */
function localize(state: ActionState<FraudReportResult>, e: ReportFormLabels["errors"]): ActionState<FraudReportResult> {
  if (!state || state.ok) return state;
  const fe = state.fieldErrors ?? {};
  const byField: Record<string, string> = {
    kind: e.kind,
    paidMoney: e.paid,
    details: e.details,
    suspect: e.tooLong,
    name: e.tooLong,
    phone: e.phone,
    email: e.email,
    consentToContact: e.consent,
    evidence: e.evidence,
    partnerOrganizationId: e.partner,
  };
  const fieldErrors: Record<string, string[]> = {};
  for (const [name, message] of Object.entries(byField)) if (fe[name]?.length) fieldErrors[name] = [message];
  const byCode: Record<string, string> = { rate_limited: e.tooMany, feature_off: e.off, invalid_file: e.evidence, too_large: e.evidence, network: e.network };
  const error = (state.code && byCode[state.code]) ?? (Object.keys(fieldErrors).length || state.code === "invalid" ? e.invalid : e.generic);
  return { ok: false, error, fieldErrors, code: state.code };
}

/**
 * "Report a fake job, agent or message". Posts the fields and the optional screenshot together to
 * /verify-staff/report (a route handler, so the file is not limited by the Server Action body size); images over
 * 4 MB are shrunk in the browser first. Without JavaScript the same form posts normally and the handler redirects
 * back with the reference. Signed-in visitors are answered in their account, so the contact fields are left out.
 * Signed-in visitors whose profile a sourcing partner submitted can name that partner when they report a partner's
 * money demand (the server checks the choice again).
 */
export function FraudReportForm({
  labels,
  locale,
  signedIn,
  initial,
  partnerOptions = [],
  initialKind = null,
}: {
  labels: ReportFormLabels;
  locale: Locale;
  signedIn: boolean;
  /** Partners that submitted the signed-in reporter (ops.partner_trust), for the "Which partner?" select. */
  partnerOptions?: ReporterPartnerOption[];
  /** Kind chosen when the page opens (?about=partner). */
  initialKind?: FraudReportKind | null;
  /** Outcome of a post without JavaScript (?reported= [&paid=1] / ?report_error=). */
  initial: { code: string | null; paid: boolean } | "invalid" | "rate_limited" | null;
}) {
  const id = useId();
  const { prefill } = useReportPrefill();
  const [state, setState] = useState<ActionState<FraudReportResult>>(() => (initial === "invalid" || initial === "rate_limited" ? { ok: false, error: "", code: initial } : null));
  const [done, setDone] = useState<Done | null>(() => (initial && typeof initial === "object" ? { result: { code: initial.code }, paid: initial.paid, nonce: 0 } : null));
  const [pending, startTransition] = useTransition();
  // The kind the visitor picked, or the one a check result handed over (a newer hand-over wins until they pick again).
  const [picked, setPicked] = useState<{ kind: FraudReportKind | null; nonce: number }>({ kind: initialKind, nonce: 0 });
  const kind = picked.nonce === prefill.nonce ? picked.kind : (prefill.kind ?? picked.kind);
  const showPartner = kind === MONEY_REPORT_KIND && partnerOptions.length > 0;
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const suspectInput = useRef<HTMLInputElement>(null);
  const sentHeading = useRef<HTMLHeadingElement>(null);
  // Same object until the result changes, so the error alert does not take focus again when a file is picked or a new try is sending.
  const shown = useMemo(() => localize(state, labels.errors), [state, labels.errors]);
  // A new "Report this number" brings the form back, even after a report was sent.
  const sent = done && done.nonce === prefill.nonce ? done : null;

  useEffect(() => {
    if (!prefill.nonce) return;
    document.getElementById("report")?.scrollIntoView({ block: "start" });
    suspectInput.current?.focus({ preventScroll: true });
  }, [prefill.nonce]);

  useEffect(() => {
    if (sent) sentHeading.current?.focus();
  }, [sent]);

  if (sent) {
    return (
      <div className="space-y-4 rounded-2xl border border-success/40 bg-success-soft p-5 sm:p-6" role="status" data-testid="report-sent">
        <h3 ref={sentHeading} tabIndex={-1} className="flex items-start gap-2 font-heading text-xl font-semibold text-foreground outline-none">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-success-strong" />
          {labels.sent.title}
        </h3>
        {sent.result.code ? (
          <p className="text-base text-foreground" data-testid="report-code">
            {formatLabel(labels.sent.code, { code: sent.result.code })}
          </p>
        ) : null}
        <p className="text-base text-foreground">{labels.sent.next}</p>
        {sent.paid ? (
          <div className="space-y-2 rounded-xl border border-warning/50 bg-white p-4">
            <p className="font-semibold text-foreground">{labels.sent.paidTitle}</p>
            <p className="text-foreground">{labels.sent.paidBody}</p>
            <a href={CYBERCRIME_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-teal-strong underline underline-offset-2 hover:no-underline">
              {labels.sent.cyberLink}
              <ExternalLink className="size-3.5" aria-hidden="true" />
              <span className="sr-only">{labels.sent.external}</span>
            </a>
          </div>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="min-h-11 bg-white"
          onClick={() => {
            setDone(null);
            setState(null);
            setFile(null);
          }}
        >
          {labels.sent.another}
        </Button>
      </div>
    );
  }

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    setFile(chosen);
    // Oversized images are shrunk on sending; anything else over the limit, or of another type, is refused now.
    setFileError(Boolean(chosen && ((chosen.type && !isEvidenceType(chosen.type)) || (chosen.size > REPORT_EVIDENCE_MAX_BYTES && !/^image\//.test(chosen.type)))));
  };

  const clearFile = () => {
    setFile(null);
    setFileError(false);
    if (fileInput.current) fileInput.current.value = "";
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (fileError) {
      fileInput.current?.focus();
      return;
    }
    const data = new FormData(event.currentTarget);
    const paid = data.get("paidMoney") === "yes";
    const nonce = prefill.nonce;
    startTransition(async () => {
      try {
        if (file) {
          const ready = await shrinkImageIfNeeded(file, { maxBytes: REPORT_EVIDENCE_MAX_BYTES });
          if (ready.size > REPORT_EVIDENCE_MAX_BYTES) {
            setState({ ok: false, error: "", fieldErrors: { evidence: [""] }, code: "too_large" });
            return;
          }
          data.set("evidence", ready, ready.name);
        }
        const response = await fetch(VERIFY_STAFF_REPORT_PATH, { method: "POST", body: data, headers: { Accept: "application/json" } });
        const result = (await response.json().catch(() => null)) as ActionResult<FraudReportResult> | null;
        if (result?.ok && result.data) {
          setDone({ result: result.data, paid, nonce });
          setState(null);
          clearFile();
        } else {
          setState(result ?? { ok: false, error: "", code: response.status === 413 ? "too_large" : "server_error" });
        }
      } catch {
        setState({ ok: false, error: "", code: "network" });
      }
    });
  };

  const err = (name: string) => (shown && !shown.ok ? shown.fieldErrors?.[name]?.[0] : undefined);
  const errorText = (name: string) =>
    err(name) ? (
      <p id={`${id}-${name}-error`} className="mt-2 text-sm font-medium text-danger-strong">
        {err(name)}
      </p>
    ) : null;
  const evidenceError = fileError ? labels.errors.evidence : err("evidence");
  const fieldLabels: Record<string, string> = {
    kind: labels.kindLegend,
    paidMoney: labels.paidLegend,
    suspect: labels.suspect,
    details: labels.details,
    evidence: labels.evidence,
    name: labels.name,
    phone: labels.phone,
    email: labels.email,
    consentToContact: labels.consent,
    partnerOrganizationId: labels.partner,
  };

  return (
    <form action={VERIFY_STAFF_REPORT_PATH} method="post" encType="multipart/form-data" onSubmit={onSubmit} noValidate className="relative space-y-6" data-testid="fraud-report-form">
      <FormErrorAlert state={shown} title={labels.errors.title} fieldLabels={fieldLabels} />
      <Honeypot />
      <input type="hidden" name="locale" value={locale} />

      <fieldset role="radiogroup" aria-required="true" aria-invalid={err("kind") ? true : undefined} aria-describedby={err("kind") ? `${id}-kind-error` : undefined} data-field-name="kind">
        <legend className="mb-3 text-base font-semibold text-foreground">
          {labels.kindLegend}
          <span aria-hidden="true" className="text-danger-strong">
            *
          </span>
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {labels.kinds.map((k) => (
            <label key={k.value} className={CHOICE}>
              <input
                type="radio"
                name="kind"
                value={k.value}
                required
                checked={kind === k.value}
                onChange={() => setPicked({ kind: k.value, nonce: prefill.nonce })}
                className="size-4 shrink-0 accent-foreground"
              />
              {k.label}
            </label>
          ))}
        </div>
        {errorText("kind")}
      </fieldset>

      {showPartner ? (
        <FormField label={labels.partner} name="partnerOrganizationId" optional labels={{ optional: labels.optional }} hint={labels.partnerHint} state={shown}>
          <select defaultValue="" className={SELECT_CLASS} data-testid="report-partner-select">
            <option value="">{labels.partnerNone}</option>
            {partnerOptions.map((o) => (
              <option key={o.organizationId} value={o.organizationId}>
                {o.name}
              </option>
            ))}
          </select>
        </FormField>
      ) : null}

      <fieldset role="radiogroup" aria-required="true" aria-invalid={err("paidMoney") ? true : undefined} aria-describedby={err("paidMoney") ? `${id}-paidMoney-error` : undefined} data-field-name="paidMoney">
        <legend className="mb-3 text-base font-semibold text-foreground">
          {labels.paidLegend}
          <span aria-hidden="true" className="text-danger-strong">
            *
          </span>
        </legend>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className={cn(CHOICE, "sm:min-w-48")}>
            <input type="radio" name="paidMoney" value="yes" required className="size-4 shrink-0 accent-foreground" />
            {labels.paidYes}
          </label>
          <label className={cn(CHOICE, "sm:min-w-48")}>
            <input type="radio" name="paidMoney" value="no" required className="size-4 shrink-0 accent-foreground" />
            {labels.paidNo}
          </label>
        </div>
        {errorText("paidMoney")}
      </fieldset>

      <FormField label={labels.suspect} name="suspect" optional labels={{ optional: labels.optional }} hint={labels.suspectHint} state={shown}>
        <Input key={prefill.nonce} ref={suspectInput} defaultValue={prefill.value} autoComplete="off" spellCheck={false} maxLength={300} className="h-12 text-base" data-testid="report-suspect" />
      </FormField>

      <FormField label={labels.details} name="details" required hint={labels.detailsHint} state={shown}>
        <Textarea rows={5} maxLength={5000} className="text-base" />
      </FormField>

      <div className="space-y-2" data-field-name="evidence">
        <label htmlFor={`${id}-evidence`} className="block text-sm font-medium text-foreground">
          {labels.evidence} <span className="font-normal text-muted-foreground">{labels.optional}</span>
        </label>
        <p id={`${id}-evidence-hint`} className="text-xs leading-relaxed text-muted-foreground">
          {labels.evidenceHint}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor={`${id}-evidence`}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-white px-4 text-sm font-semibold text-foreground hover:bg-surface-subtle has-focus-visible:outline-2"
          >
            <FileUp aria-hidden="true" className="size-4" />
            {/* Visual button only: the field is named by the label above, and browsers announce the chosen file. */}
            <span aria-hidden="true" className="max-w-64 truncate">
              {file ? file.name : labels.evidence}
            </span>
            <input
              ref={fileInput}
              id={`${id}-evidence`}
              name="evidence"
              type="file"
              accept={REPORT_EVIDENCE_ACCEPT}
              onChange={onFile}
              aria-invalid={evidenceError ? true : undefined}
              aria-describedby={[`${id}-evidence-hint`, evidenceError ? `${id}-evidence-error` : null].filter(Boolean).join(" ")}
              className="sr-only"
            />
          </label>
          {file ? (
            <button type="button" onClick={clearFile} className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-foreground underline underline-offset-4 hover:bg-surface-subtle">
              <X aria-hidden="true" className="size-4" />
              {labels.removeFile}
            </button>
          ) : null}
        </div>
        {evidenceError ? (
          <p id={`${id}-evidence-error`} className="text-sm font-medium text-danger-strong">
            {evidenceError}
          </p>
        ) : null}
      </div>

      {signedIn ? (
        <p className="rounded-xl border border-border bg-surface-subtle p-4 text-sm text-foreground" data-testid="report-signed-in">
          {labels.signedIn}
        </p>
      ) : (
        <fieldset className="space-y-4 rounded-xl border border-border p-4 sm:p-5">
          <legend className="px-1 text-base font-semibold text-foreground">
            {labels.contactTitle} <span className="font-normal text-muted-foreground">{labels.optional}</span>
          </legend>
          <p className="text-sm text-muted-foreground">{labels.contactHint}</p>
          <FormField label={labels.name} name="name" state={shown}>
            <Input autoComplete="name" maxLength={120} className="h-12 text-base" />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={labels.phone} name="phone" state={shown}>
              <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={24} className="h-12 text-base" />
            </FormField>
            <FormField label={labels.email} name="email" state={shown}>
              <Input type="email" inputMode="email" autoComplete="email" spellCheck={false} maxLength={254} className="h-12 text-base" />
            </FormField>
          </div>
          <div data-field-name="consentToContact">
            <div className="flex items-start gap-3">
              <input
                id={`${id}-consent`}
                type="checkbox"
                name="consentToContact"
                value="true"
                aria-invalid={err("consentToContact") ? true : undefined}
                aria-describedby={err("consentToContact") ? `${id}-consentToContact-error` : undefined}
                className="mt-0.5 size-5 shrink-0 rounded border-input accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
              />
              <label htmlFor={`${id}-consent`} className="text-sm leading-relaxed text-foreground">
                {labels.consent}
              </label>
            </div>
            {errorText("consentToContact")}
          </div>
        </fieldset>
      )}

      <p className="text-sm text-muted-foreground">{labels.privacy}</p>

      <button type="submit" disabled={pending} className={cn(SUBMIT_PILL, "inline-flex items-center justify-center gap-2 disabled:opacity-75")} data-testid="report-submit">
        {pending ? <Spinner aria-hidden="true" /> : null}
        {pending ? labels.sending : labels.submit}
      </button>
    </form>
  );
}
