/**
 * Plain-string labels for the worker story components (client-safe). The server builds them from the `worker-story`
 * catalogue (src/modules/worker-stories/i18n.ts): client components get no translator. Templates keep their
 * `{placeholders}` and are filled with `fillLabel`.
 */
import type { WorkerStoryLocale } from "@/db/schema/worker-stories";
import type { ActionState } from "@/lib/actions";

/** Error codes (action codes and zod message keys "error.<code>") explained in the worker's language. */
export const STORY_ERROR_CODES = [
  "rate_limited",
  "not_eligible",
  "already_shared",
  "link_expired",
  "too_large",
  "photo_type",
  "photo_missing",
  "consent_required",
  "story_short",
  "story_long",
  "part_long",
  "trade",
  "country",
  "locale",
  "name_style",
  "verify_phone",
  "minor",
  "feature_off",
  "stale",
  "network",
  "invalid",
] as const;
export type StoryErrorCode = (typeof STORY_ERROR_CODES)[number];
export type StoryErrorLabels = Record<StoryErrorCode | "generic", string>;

const isStoryErrorCode = (code: string): code is StoryErrorCode => (STORY_ERROR_CODES as readonly string[]).includes(code);

/** "{count} of {max}" → "12 of 1500". Unknown placeholders stay as they are. */
export function fillLabel(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

/** An error code, or a zod message key "error.<code>", as text in the worker's language. */
export function storyErrorText(keyOrCode: string | null | undefined, errors: StoryErrorLabels): string {
  const code = (keyOrCode ?? "").replace(/^error\./, "");
  return isStoryErrorCode(code) ? errors[code] : errors.generic;
}

/**
 * A failed result with every message in the worker's language (the server's English text is dropped). Mistakes in
 * the fields (code "invalid", or field errors without a known code, as createFormAction returns them) get "check the
 * fields marked below" on top, not "something went wrong".
 */
export function localisedStoryFailure<T>(state: ActionState<T>, errors: StoryErrorLabels): ActionState<T> {
  if (!state || state.ok) return state;
  const fieldErrors = state.fieldErrors ? Object.fromEntries(Object.entries(state.fieldErrors).map(([name, list]) => [name, list.map((m) => storyErrorText(m, errors))])) : undefined;
  const known = state.code !== undefined && isStoryErrorCode(state.code);
  const error = known ? storyErrorText(state.code, errors) : fieldErrors && Object.keys(fieldErrors).length > 0 ? errors.invalid : errors.generic;
  return { ok: false, error, fieldErrors, code: state.code };
}

export type StoryFormLabels = {
  title: string;
  intro: string;
  story: string;
  storyHint: string;
  helped: string;
  helpedHint: string;
  advice: string;
  adviceHint: string;
  trade: string;
  country: string;
  countryNone: string;
  locale: string;
  localeNames: Record<WorkerStoryLocale, string>;
  photo: string;
  photoHint: string;
  photoChoose: string;
  photoRemove: string;
  photoPreviewAlt: string;
  showPhoto: string;
  showPhotoHint: string;
  nameStyle: string;
  /** Already filled with the worker's own name ("First name: Ravi"). */
  nameFirst: string;
  nameInitials: string;
  consent: string;
  consentNote: string;
  noFees: string;
  optional: string;
  submit: string;
  sending: string;
  /** "{count} of {max} characters". */
  counter: string;
  errorsTitle: string;
  success: { title: string; text: string };
  errors: StoryErrorLabels;
};

export type MyStoryLabels = {
  statusTitle: string;
  errorsTitle: string;
  /** "Sent on {date}" (date filled by the server). */
  sentOn: string;
  view: string;
  yourWords: string;
  parts: { story: string; helped: string; advice: string };
  choices: {
    title: string;
    nameStyle: string;
    nameFirst: string;
    nameInitials: string;
    showPhoto: string;
    noPhoto: string;
    save: string;
    saving: string;
    saved: string;
  };
  confirm: { title: string; intro: string; before: string; after: string; agree: string; keep: string; agreed: string; kept: string };
  withdraw: { button: string; title: string; body: string; confirm: string; cancel: string; pending: string; done: string };
  errors: StoryErrorLabels;
};

export type StoryCardLabels = {
  partStory: string;
  partHelped: string;
  partAdvice: string;
  /** "Shared in {date}". */
  sharedOn: string;
  /** "In {name}’s own words". */
  ownWords: string;
  typoNote: string;
  /** "Wording agreed with {name}". */
  confirmedNote: string;
  /** "Written in {language}". */
  writtenIn: string;
  /** "Photo of {name}". */
  photoAlt: string;
  languages: Record<WorkerStoryLocale, string>;
};
