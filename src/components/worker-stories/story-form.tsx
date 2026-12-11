"use client";

import { Camera, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";

import { shrinkImageIfNeeded } from "@/components/documents/shrink-image";
import { Honeypot } from "@/components/public/forms/form-parts";
import { FormErrorAlert, FormField, SubmitButton, fieldErrorsFor } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { WorkerStoryLocale, WorkerStoryNameStyle } from "@/db/schema/worker-stories";
import type { ActionResult, ActionState } from "@/lib/actions";
import {
  STORIES_SUBMIT_PATH,
  STORY_LOCALES,
  STORY_MAX,
  STORY_PART_MAX,
  STORY_PHOTO_ACCEPT,
  STORY_PHOTO_MAX_BYTES,
  STORY_PHOTO_MAX_SIDE,
  STORY_TRADE_MAX,
} from "@/modules/worker-stories/rules";

import { fillLabel, localisedStoryFailure, type StoryFormLabels } from "./labels";

type Option = { value: string; label: string };
export type StoryFormVia = { via: "portal" } | { via: "checkin"; code: string };

const INPUT = "h-12 text-base md:text-base";
const SELECT =
  "h-12 w-full rounded-lg border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const CHECK = "mt-0.5 size-6 shrink-0 rounded border-input accent-[var(--brand-navy)] focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * The worker's story form (People Portal and check-in link): the story, what helped and advice (all in the worker's
 * own words), trade and country (prefilled from the CV), the language they wrote in, an optional photo (shrunk in the
 * browser, kept only when "show my photo" is ticked), how the name shows (both previews made from the CV name on the
 * server) and the required permission to show it. Posts multipart to /stories/submit; every message is in the page
 * language.
 */
export function StoryForm({
  labels,
  via,
  lang,
  defaults,
  countries,
}: {
  labels: StoryFormLabels;
  via: StoryFormVia;
  lang: WorkerStoryLocale;
  defaults: { trade: string; countryCode: string | null };
  countries: Option[];
}) {
  const router = useRouter();
  const id = useId();
  const [state, setState] = useState<ActionState<{ storyId: string | null }>>(null);
  const [pending, start] = useTransition();
  const [length, setLength] = useState(0);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // The preview URL is made when a photo is chosen and released when it changes or the form goes away.
  const previewUrl = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );
  const choosePhoto = (file: File | null) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = file ? URL.createObjectURL(file) : null;
    setPreview(previewUrl.current);
    setPhoto(file);
    // Forget the chosen file too, so choosing the same photo again fires a change.
    if (!file && fileInput.current) fileInput.current.value = "";
  };

  // Same object until the result changes, so the error alert does not take focus again on every keystroke.
  const shown = useMemo(() => localisedStoryFailure(state, labels.errors), [state, labels.errors]);
  const errorsFor = (name: string) => fieldErrorsFor(shown, name);
  const photoErrors = photoError ? [photoError] : errorsFor("photo");

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    body.delete("photo");
    setPhotoError(null);
    start(async () => {
      try {
        if (photo && body.get("showPhoto")) {
          const prepared = await shrinkImageIfNeeded(photo, { maxBytes: STORY_PHOTO_MAX_BYTES, maxSide: STORY_PHOTO_MAX_SIDE });
          if (prepared.size > STORY_PHOTO_MAX_BYTES) {
            setPhotoError(labels.errors.too_large);
            return;
          }
          body.set("photo", prepared, prepared.name);
        }
        const response = await fetch(STORIES_SUBMIT_PATH, { method: "POST", body, headers: { Accept: "application/json" } });
        const result = (await response.json().catch(() => null)) as ActionResult<{ storyId: string | null }> | null;
        setState(result ?? { ok: false, error: labels.errors.generic });
        if (result?.ok) {
          toast.success(labels.success.title, { description: labels.success.text });
          router.refresh();
        }
      } catch {
        setState({ ok: false, error: labels.errors.network, code: "network" });
      }
    });
  };

  if (state?.ok) {
    return (
      <div role="status" className="space-y-2 rounded-2xl border border-border bg-white p-6" data-testid="story-sent">
        <h2 className="font-heading text-xl font-semibold text-foreground">{labels.success.title}</h2>
        <p className="text-muted-foreground">{labels.success.text}</p>
      </div>
    );
  }

  const optional = { optional: labels.optional };
  return (
    <form onSubmit={onSubmit} noValidate aria-labelledby={`${id}-title`} className="relative space-y-6 rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-8" data-testid="story-form">
      <div>
        <h2 id={`${id}-title`} className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
          {labels.title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{labels.intro}</p>
      </div>
      <FormErrorAlert state={shown} title={labels.errorsTitle} />
      <Honeypot />
      <input type="hidden" name="via" value={via.via} />
      {via.via === "checkin" ? <input type="hidden" name="code" value={via.code} /> : null}
      <input type="hidden" name="lang" value={lang} />

      <FormField label={labels.story} name="story" required errors={errorsFor("story")} hint={labels.storyHint}>
        <Textarea rows={7} maxLength={STORY_MAX} onChange={(e) => setLength(e.target.value.length)} className="min-h-40 text-base md:text-base" />
      </FormField>
      <p aria-live="polite" className="-mt-4 text-right text-sm text-muted-foreground tabular-nums">
        {fillLabel(labels.counter, { count: length, max: STORY_MAX })}
      </p>
      <FormField label={labels.helped} name="helped" optional labels={optional} errors={errorsFor("helped")} hint={labels.helpedHint}>
        <Textarea rows={3} maxLength={STORY_PART_MAX} className="text-base md:text-base" />
      </FormField>
      <FormField label={labels.advice} name="advice" optional labels={optional} errors={errorsFor("advice")} hint={labels.adviceHint}>
        <Textarea rows={3} maxLength={STORY_PART_MAX} className="text-base md:text-base" />
      </FormField>

      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label={labels.trade} name="trade" required errors={errorsFor("trade")}>
          <Input defaultValue={defaults.trade} maxLength={STORY_TRADE_MAX} autoComplete="off" className={INPUT} />
        </FormField>
        <FormField label={labels.country} name="countryCode" optional labels={optional} errors={errorsFor("countryCode")}>
          <select className={SELECT} defaultValue={defaults.countryCode ?? ""}>
            <option value="">{labels.countryNone}</option>
            {countries.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <FormField label={labels.locale} name="locale" required errors={errorsFor("locale")}>
        <select className={SELECT} defaultValue={lang}>
          {STORY_LOCALES.map((l) => (
            <option key={l} value={l} lang={l}>
              {labels.localeNames[l]}
            </option>
          ))}
        </select>
      </FormField>

      <NameStyleChoice labels={labels} errors={errorsFor("nameStyle")} defaultValue="first_name" />

      <fieldset className="space-y-3 rounded-xl border border-border bg-surface-subtle p-4" data-field-name="photo">
        <legend className="px-1 text-base font-semibold text-foreground">
          {labels.photo} <span className="font-normal text-muted-foreground">{labels.optional}</span>
        </legend>
        <p id={`${id}-photo-hint`} className="text-sm text-muted-foreground">
          {labels.photoHint}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          {preview ? <Image src={preview} alt={labels.photoPreviewAlt} width={80} height={80} unoptimized className="size-20 rounded-full border border-border object-cover" /> : null}
          {/* The input sits inside its label, so the label shows the keyboard focus of the visually hidden input. */}
          <label
            htmlFor={`${id}-photo`}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-navy/30 bg-white px-4 py-2 text-base font-semibold text-navy hover:border-navy/60 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
          >
            <Camera className="size-5 shrink-0" aria-hidden="true" />
            <span>{photo ? photo.name : labels.photoChoose}</span>
            <input
              ref={fileInput}
              id={`${id}-photo`}
              type="file"
              name="photo"
              accept={STORY_PHOTO_ACCEPT}
              aria-describedby={photoErrors?.length ? `${id}-photo-hint ${id}-photo-error` : `${id}-photo-hint`}
              aria-invalid={photoErrors?.length ? true : undefined}
              className="sr-only"
              onChange={(e) => {
                choosePhoto(e.target.files?.[0] ?? null);
                setPhotoError(null);
              }}
            />
          </label>
          {photo ? (
            <button
              type="button"
              onClick={() => {
                choosePhoto(null);
                // The button goes away with the photo: keep the keyboard focus on the photo picker.
                fileInput.current?.focus();
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-4 text-sm font-semibold text-foreground hover:bg-surface-subtle"
            >
              <X className="size-4" aria-hidden="true" />
              {labels.photoRemove}
            </button>
          ) : null}
        </div>
        {photoErrors?.length ? (
          <p id={`${id}-photo-error`} className="text-sm font-medium text-danger-strong">
            {photoErrors[0]}
          </p>
        ) : null}
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input type="checkbox" name="showPhoto" value="true" aria-describedby={`${id}-show-hint`} className={CHECK} />
          <span className="text-base font-medium leading-snug text-foreground">{labels.showPhoto}</span>
        </label>
        <p id={`${id}-show-hint`} className="pl-9 text-sm text-muted-foreground">
          {labels.showPhotoHint}
        </p>
      </fieldset>

      <ConsentChoice labels={labels} errors={errorsFor("consentToPublish")} />
      <p className="text-sm font-medium text-foreground">{labels.noFees}</p>

      <SubmitButton pending={pending} pendingLabel={labels.sending} className="h-auto min-h-14 w-full rounded-full px-8 text-base font-semibold sm:w-auto" data-testid="story-submit">
        {labels.submit}
      </SubmitButton>
    </form>
  );
}

/** "How should your name show?" with both previews made from the CV name. */
export function NameStyleChoice({
  labels,
  errors,
  defaultValue,
}: {
  labels: Pick<StoryFormLabels, "nameStyle" | "nameFirst" | "nameInitials">;
  errors?: string[];
  defaultValue: WorkerStoryNameStyle;
}) {
  const id = useId();
  const invalid = Boolean(errors?.length);
  const options: { value: WorkerStoryNameStyle; label: string }[] = [
    { value: "first_name", label: labels.nameFirst },
    { value: "initials", label: labels.nameInitials },
  ];
  return (
    <fieldset data-field-name="nameStyle" aria-describedby={invalid ? `${id}-error` : undefined} className="space-y-2">
      <legend className="text-base font-semibold text-foreground">{labels.nameStyle}</legend>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-4 has-[:checked]:border-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring">
            <input type="radio" name="nameStyle" value={o.value} defaultChecked={o.value === defaultValue} className="size-5 accent-[var(--brand-navy)]" />
            <span dir="auto" className="text-base text-foreground">
              {o.label}
            </span>
          </label>
        ))}
      </div>
      {invalid ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger-strong">
          {errors![0]}
        </p>
      ) : null}
    </fieldset>
  );
}

/** The required permission, never pre-ticked, with the full consent text. */
function ConsentChoice({ labels, errors }: { labels: StoryFormLabels; errors?: string[] }) {
  const id = useId();
  const invalid = Boolean(errors?.length);
  return (
    <div className="rounded-xl border border-border bg-surface-subtle p-4" data-field-name="consentToPublish">
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3">
        <input
          id={id}
          type="checkbox"
          name="consentToPublish"
          value="true"
          required
          aria-required="true"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-note ${id}-error` : `${id}-note`}
          className={CHECK}
        />
        <span className="text-base font-medium leading-snug text-foreground">
          {labels.consent}
          <span aria-hidden="true" className="text-danger-strong">
            {" "}
            *
          </span>
        </span>
      </label>
      <p id={`${id}-note`} className="mt-1 pl-9 text-sm text-muted-foreground">
        {labels.consentNote}
      </p>
      {invalid ? (
        <p id={`${id}-error`} className="mt-1 pl-9 text-sm font-medium text-danger-strong">
          {errors![0]}
        </p>
      ) : null}
    </div>
  );
}
