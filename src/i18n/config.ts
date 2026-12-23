/**
 * Internationalisation config (client-safe).
 * The People Portal and authentication screens are multilingual; business portals are English-first.
 * Add a language: add it to LOCALES + LOCALE_LABELS, create src/i18n/messages/<locale>/*.json,
 * and register the files in src/i18n/messages/index.ts. Missing keys fall back to English.
 */
export const LOCALES = ["en", "hi", "te"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "vsg_locale";

export const LOCALE_LABELS: Record<Locale, { label: string; english: string }> = {
  en: { label: "English", english: "English" },
  hi: { label: "हिन्दी", english: "Hindi" },
  te: { label: "తెలుగు", english: "Telugu" },
};

/**
 * Public-only languages: the translated public pages (homepage, /candidates, /safe-recruitment) also offer Odia and
 * Arabic. Only the PUBLIC_NAMESPACES catalogues exist for them (src/i18n/messages/<locale>/public-*.json); the People
 * Portal, auth, emails and the saved preference stay on LOCALES. Odia and Arabic copy: native-speaker review pending.
 */
export const PUBLIC_ONLY_LOCALES = ["or", "ar"] as const;
export type PublicOnlyLocale = (typeof PUBLIC_ONLY_LOCALES)[number];
export const PUBLIC_LOCALES = [...LOCALES, ...PUBLIC_ONLY_LOCALES] as const;
export type PublicLocale = (typeof PUBLIC_LOCALES)[number];
export const PUBLIC_NAMESPACES = ["public-marketing", "public-safety"] as const;
export type PublicNamespace = (typeof PUBLIC_NAMESPACES)[number];

export const PUBLIC_LOCALE_LABELS: Record<PublicLocale, { label: string; english: string }> = {
  ...LOCALE_LABELS,
  or: { label: "ଓଡ଼ିଆ", english: "Odia" },
  ar: { label: "العربية", english: "Arabic" },
};

export function isPublicLocale(value: string | null | undefined): value is PublicLocale {
  return !!value && (PUBLIC_LOCALES as readonly string[]).includes(value);
}

/**
 * Public language saved from the "Language & region" dialog when it is a public-only language (Odia, Arabic), which
 * LOCALE_COOKIE cannot hold. English, Hindi and Telugu are saved in LOCALE_COOKIE (and the user profile) instead.
 */
export const PUBLIC_LOCALE_COOKIE = "vsg_public_locale";
/** Visitor's region from the "Language & region" dialog (one of PUBLIC_REGIONS). */
export const REGION_COOKIE = "vsg_region";
/** Set once the first-visit "Language & region" prompt has been answered or dismissed. */
export const PREFS_SEEN_COOKIE = "vsg_prefs_seen";

export const PUBLIC_REGIONS = [
  { code: "IN", label: "India" },
  { code: "AE", label: "UAE" },
  { code: "SA", label: "Saudi Arabia" },
  { code: "QA", label: "Qatar" },
  { code: "KW", label: "Kuwait" },
  { code: "OM", label: "Oman" },
  { code: "BH", label: "Bahrain" },
  { code: "SG", label: "Singapore" },
  { code: "MY", label: "Malaysia" },
  { code: "EU", label: "Europe" },
  { code: "OTHER", label: "Other" },
] as const;
export type PublicRegion = (typeof PUBLIC_REGIONS)[number]["code"];

export function isPublicRegion(value: string | null | undefined): value is PublicRegion {
  return !!value && PUBLIC_REGIONS.some((r) => r.code === value);
}

/** Writing direction of a page language (Arabic is right-to-left). */
export function localeDir(locale: PublicLocale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

/**
 * One namespace per area so different owners never edit the same file.
 * talent-* namespaces are sent to every People Portal page (src/app/talent/layout.tsx). The worker-*, checkin,
 * staff-check, practice-tests, walkin-queue and offer-check namespaces are server-side only (getT / MESSAGES[locale]):
 * they are used on public pages too (/checkin, /family, /verify-staff, /practice-tests, /queue, /queue-display,
 * /check-my-offer, /documents, /stories, /call-back, /tools), so client components get their labels as props.
 * worker-callback (the call-back form), worker-travel-steps (the worker's current travel step) and worker-tools (/tools
 * and its checker and converter) follow the same rule.
 * worker-privacy (People Portal privacy self-service), worker-home (People Portal home: next step, journey, tools) and
 * worker-calendar ("Add to calendar" files and links on /book pages and in the People Portal) follow it too.
 * They exist in LOCALES only (no Odia or Arabic files): public pages fall back to English for or/ar.
 * form-fields holds the shared words of staff-defined extra questions on public forms (choose, yes, no, errors); the
 * question wording itself is typed by staff per language (form_custom_fields). Same rule: server-side, LOCALES only.
 * worker-whatsapp holds the texts of WhatsApp messages that staff send (message templates with {placeholders}, read
 * raw, never through translate()).
 * Wave 9: worker-english (/tools/english-for-work page words around the word lists), country-guides (the practical
 * guide section of /jobs-abroad/<country>) and worker-time (/tools/time-converter) follow the worker-tools rule:
 * server-side, LOCALES only (Odia and Arabic visitors see English), client labels as props.
 * Wave 10: worker-notices (notice cards on the People Portal home and notice-type words), worker-money
 * (/tools/savings-planner and /tools/photo-checker) and worker-journey (/how-it-works, the homepage journey timeline and
 * the People Portal how it works card) follow the same rule.
 * Wave 11: worker-compare (/tools/compare-offers and /talent/saved/compare), worker-questions (/talent/questions and
 * /faqs/workers page words; the questions and answers themselves are typed by staff per language) and a11y-bar (the
 * accessibility bar on the public website and in the People Portal) follow the same rule.
 * Wave 13: worker-chat (the website chat window: labels, offline choices, consent line) follows the same rule:
 * server-side, LOCALES only (Odia and Arabic visitors see English), client labels as props.
 * Wave 14: worker-welfare (the People Portal travel page card: insurance, PDOT and official help links) and
 * worker-interview (online interview words on the entry pass and the WhatsApp reminder template, read raw like
 * worker-whatsapp) follow the same rule: server-side, LOCALES only, client labels as props.
 * Wave 15: worker-cv-maker (/tools/cv-maker and /talent/cv-maker form words and the PDF headings) and worker-test-record
 * (the test details on the public certificate check) follow the same rule: server-side, LOCALES only, client labels as props.
 * Wave 16: worker-telegram (the Telegram job alerts bot's messages, read on the server by the webhook), worker-care (care
 * after flying: the check-in page words and the People Portal card) and worker-scanner (the document scanner's words,
 * passed to the upload components as props) follow the same rule: server-side, LOCALES only, client labels as props.
 * Wave 17: worker-switched-off (the People Portal notice on a page whose switch is off, e.g. Find jobs or Apply) follows
 * the same rule: server-side, LOCALES only, client labels as props.
 */
export const NAMESPACES = [
  "common",
  "auth",
  "talent-dashboard",
  "talent-profile",
  "talent-jobs",
  "talent-training",
  "talent-account",
  "talent-messages",
  "public-safety",
  "public-marketing",
  "checkin",
  "worker-help",
  "worker-family",
  "worker-return",
  "worker-travel",
  "staff-check",
  "practice-tests",
  "worker-salary",
  "worker-whatsapp",
  "worker-refer",
  "walkin-queue",
  "offer-check",
  "worker-documents",
  "worker-story",
  "worker-callback",
  "worker-travel-steps",
  "worker-tools",
  "worker-privacy",
  "worker-home",
  "worker-calendar",
  "form-fields",
  "worker-english",
  "country-guides",
  "worker-time",
  "worker-notices",
  "worker-money",
  "worker-journey",
  "worker-compare",
  "worker-questions",
  "a11y-bar",
  "worker-offline",
  "campus-drive",
  "worker-chat",
  "worker-welfare",
  "worker-interview",
  "worker-cv-maker",
  "worker-test-record",
  "worker-telegram",
  "worker-care",
  "worker-scanner",
  "worker-switched-off",
] as const;
export type Namespace = (typeof NAMESPACES)[number];

export function isLocale(value: string | null | undefined): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}

export type Messages = Record<string, string>;

/** Interpolate "{name}" placeholders; pick "<key>_one"/"<key>_other" when vars.count is a number. */
export function translate(messages: Messages, fallback: Messages, key: string, vars?: Record<string, string | number>, locale: string = "en"): string {
  let lookupKey = key;
  if (vars && typeof vars.count === "number") {
    const rule = new Intl.PluralRules(locale).select(vars.count);
    const pluralKey = `${key}_${rule}`;
    if (messages[pluralKey] ?? fallback[pluralKey]) lookupKey = pluralKey;
    else if (messages[`${key}_other`] ?? fallback[`${key}_other`]) lookupKey = `${key}_other`;
  }
  const template = messages[lookupKey] ?? fallback[lookupKey] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => (vars[name] !== undefined ? String(vars[name]) : `{${name}}`));
}
