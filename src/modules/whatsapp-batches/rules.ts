/**
 * WhatsApp templates and send to many: constants, English admin labels and the pure rules (client-safe; imports only
 * types from the schema, so client components do not pull in Drizzle). Worker-facing texts live in the
 * `worker-whatsapp` catalogue (en/hi/te) and are read raw by i18n.ts. rules.test.ts checks that every label map
 * covers its schema enum.
 */
import type { Tone } from "@/components/shared/tones";
import type { PlatformPermission } from "@/config/permissions";
import type {
  WhatsappBatchSource,
  WhatsappBatchStatus,
  WhatsappBatchValues,
  WhatsappBuiltInTemplate,
  WhatsappExclusionReason,
  WhatsappLanguage,
  WhatsappOptOutReason,
  WhatsappOptOutScope,
  WhatsappRecipientStatus,
  WhatsappSkipReason,
  WhatsappTemplatePurpose,
} from "@/db/schema/whatsapp-messages";
import { VENUE_UTC_OFFSET_MINUTES } from "@/modules/bookings/rules";
import { displayFirstName } from "@/modules/family-contacts/rules";
import { CV_SUBMISSION_FILTER_KEYS } from "@/modules/operations/cv-submission-schemas";

// ---------------------------------------------------------------------------
// Paths and limits
// ---------------------------------------------------------------------------

export const WHATSAPP_PATH = "/admin/whatsapp";
export const NEW_BATCH_PATH = `${WHATSAPP_PATH}/new`;
export const TEMPLATES_PATH = `${WHATSAPP_PATH}/templates`;
export const OPT_OUTS_PATH = `${WHATSAPP_PATH}/opt-outs`;

export function batchPath(id: string): string {
  return `${WHATSAPP_PATH}/${id}`;
}

/** The logged GET route that reveals the number and opens WhatsApp (never prefetched: a plain <a>). */
export function openChatPath(batchId: string, recipientId: string): string {
  return `${WHATSAPP_PATH}/${batchId}/open/${recipientId}`;
}

/** See, make and work batches, the CV page card and opt-outs (findMatches needs candidates.view). */
export const BATCH_PERMISSIONS = ["candidates.manage", "candidates.view"] as const satisfies readonly PlatformPermission[];
/** Open chats (the number goes to WhatsApp, logged). */
export const OPEN_PERMISSIONS = [...BATCH_PERMISSIONS, "candidates.view_contact"] as const satisfies readonly PlatformPermission[];
/** See the template library (read-only without notifications.templates). */
export const LIBRARY_PERMISSIONS = ["candidates.manage", "notifications.templates"] as const satisfies readonly PlatformPermission[];
/** Create, reword, archive and restore templates (worker-facing wording stays with the owners of notification texts). */
export const TEMPLATE_EDIT_PERMISSION = "notifications.templates" satisfies PlatformPermission;

/** Batches still open this many days after they were made are closed by the daily task (dates and places go stale). */
export const BATCH_OPEN_DAYS = 14;
/** Hard cap on people in one batch (the setting cannot go higher; requirement matches list at most 200 per source). */
export const HARD_MAX_RECIPIENTS = 200;
export const BODY_MAX = 1000;
export const VALUE_MAX = 200;
export const NOTE_MAX = 300;
export const LINK_MAX = 500;
export const TITLE_MAX = 120;
export const TEMPLATE_TITLE_MAX = 80;
export const SOURCE_LABEL_MAX = 160;
/** The finished text (wa.me links grow fast with Hindi and Telugu characters). */
export const RENDERED_MAX = 4000;
/** Lists on the pages. */
export const BATCH_PAGE_SIZE = 25;
export const OPT_OUT_PAGE_SIZE = 50;
export const CV_HISTORY_LIMIT = 10;

/** Burst limits per staff member (code constants, not settings). */
export const OPEN_BURST = { limit: 40, windowSeconds: 600 } as const;
export const CREATE_BURST = { limit: 30, windowSeconds: 3600 } as const;

/** Settings (Settings, Recruitment): defaults and bounds, the same as the settings catalogue. */
export const SETTING_BOUNDS = {
  maxRecipients: { def: 100, min: 1, max: HARD_MAX_RECIPIENTS },
  dailyOpens: { def: 150, min: 10, max: 500 },
  repeatGapDays: { def: 3, min: 0, max: 30 },
  keepDays: { def: 365, min: 90, max: 730 },
} as const;

/** A stored setting as a whole number within its bounds (the default when it is not a number). */
export function clampSetting(value: unknown, bounds: { def: number; min: number; max: number }): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(n)) return bounds.def;
  return Math.min(bounds.max, Math.max(bounds.min, Math.trunc(n)));
}

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------------

export const PERSON_PLACEHOLDERS = ["name", "trade", "ref", "upload_link", "pass_link"] as const;
export type PersonPlaceholder = (typeof PERSON_PLACEHOLDERS)[number];
/** Values staff fill once for the whole batch (the keys of WhatsappBatchValues, in form order). */
export const BATCH_PLACEHOLDERS = ["job", "country", "date", "time", "venue", "link", "note"] as const satisfies readonly (keyof WhatsappBatchValues)[];
export type BatchPlaceholder = (typeof BATCH_PLACEHOLDERS)[number];
export const FIXED_PLACEHOLDERS = ["status_link", "office_phone"] as const;
export type FixedPlaceholder = (typeof FIXED_PLACEHOLDERS)[number];
export type PlaceholderKey = PersonPlaceholder | BatchPlaceholder | FixedPlaceholder;

export type PlaceholderScope = "person" | "batch" | "fixed";

/** Every placeholder a template may use, with the words staff see in the editor. */
export const PLACEHOLDERS = {
  name: { scope: "person", label: "First name", hint: "From the CV, profile or booking." },
  trade: { scope: "person", label: "Trade", hint: "The person's trade. The line is left out when it is not known." },
  ref: { scope: "person", label: "Reference", hint: "CV or booking reference. Left out for People Portal profiles." },
  upload_link: { scope: "person", label: "Private document upload link", hint: "People who sent a CV only. A fresh 7-day link is made when the chat opens." },
  pass_link: { scope: "person", label: "Entry pass link", hint: "People who booked a slot, while QR check-in is on." },
  job: { scope: "batch", label: "Job", hint: "Same for everyone in the batch." },
  country: { scope: "batch", label: "Country", hint: "Same for everyone. Written in the message language." },
  date: { scope: "batch", label: "Date", hint: "Same for everyone." },
  time: { scope: "batch", label: "Time", hint: "Same for everyone." },
  venue: { scope: "batch", label: "Place", hint: "Same for everyone." },
  link: { scope: "batch", label: "Link", hint: "The address of a page on our own website." },
  note: { scope: "batch", label: "Note", hint: "Same text for everyone. No medical results or personal details." },
  status_link: { scope: "fixed", label: "Status page link", hint: "Our public status page. People who sent a CV only, while the status page is on." },
  office_phone: { scope: "fixed", label: "Office phone", hint: "The office number from the website contact details." },
} as const satisfies Record<PlaceholderKey, { scope: PlaceholderScope; label: string; hint: string }>;

export const PLACEHOLDER_KEYS = Object.keys(PLACEHOLDERS) as PlaceholderKey[];

/** How person and fixed placeholders look in previews where no real person is meant. */
export const PREVIEW_STAND_INS = {
  name: "[first name]",
  trade: "[trade]",
  ref: "[reference]",
  upload_link: "[private upload link]",
  pass_link: "[entry pass link]",
  status_link: "[status page link]",
  office_phone: "[office phone]",
} as const satisfies Record<PersonPlaceholder | FixedPlaceholder, string>;

/** {anything} without nested braces or line breaks. */
const TOKEN = /\{([^{}\n]*)\}/g;

function isPlaceholderKey(name: string): name is PlaceholderKey {
  return Object.hasOwn(PLACEHOLDERS, name);
}

/** The names inside every {…} of a text, once each, in order of appearance (raw: "{ name }" gives " name "). */
export function placeholdersIn(body: string): string[] {
  return [...new Set([...body.matchAll(TOKEN)].map((m) => m[1] ?? ""))];
}

/** Placeholders that are not on the list ("salary", " name "). */
export function unknownPlaceholders(body: string): string[] {
  return placeholdersIn(body).filter((name) => !isPlaceholderKey(name));
}

/** A "{" without its "}" (or the other way round), or braces inside braces. */
export function hasUnbalancedBraces(body: string): boolean {
  let open = false;
  for (const ch of body) {
    if (ch === "{") {
      if (open) return true;
      open = true;
    } else if (ch === "}") {
      if (!open) return true;
      open = false;
    } else if (ch === "\n" && open) {
      return true;
    }
  }
  return open;
}

/** The batch values a text uses, in form order. */
export function batchValuesUsed(body: string): BatchPlaceholder[] {
  const used = new Set(placeholdersIn(body));
  return BATCH_PLACEHOLDERS.filter((k) => used.has(k));
}

export type PersonValues = Partial<Record<PersonPlaceholder, string>>;
export type FixedValues = Partial<Record<FixedPlaceholder, string>>;

/**
 * The finished message. Fills every placeholder; a line holding a placeholder without a value (or an unknown one) is
 * left out, so a profile never gets "Your reference: {ref}". Repeated blank lines collapse, the text is trimmed, the
 * stop line (job alerts) is added after a blank line and the whole text is capped at RENDERED_MAX.
 */
export function renderMessage(input: { body: string; values: WhatsappBatchValues; person: PersonValues; fixed: FixedValues; stopLine: string | null }): string {
  const filled = new Map<string, string>();
  for (const source of [input.values, input.person, input.fixed] as Record<string, string | undefined>[]) {
    for (const [key, value] of Object.entries(source)) {
      const v = value?.replace(/\r\n?/g, "\n").trim();
      if (v) filled.set(key, v);
    }
  }
  const kept: string[] = [];
  for (const line of input.body.replace(/\r\n?/g, "\n").split("\n")) {
    const names = [...line.matchAll(TOKEN)].map((m) => m[1] ?? "");
    if (names.some((name) => !filled.has(name))) continue;
    kept.push(line.replace(TOKEN, (_match, name: string) => filled.get(name) ?? "").trimEnd());
  }
  let text = kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const stop = input.stopLine?.trim() ?? "";
  const room = RENDERED_MAX - (stop ? stop.length + 2 : 0);
  if (text.length > room) text = `${text.slice(0, Math.max(0, room - 1)).trimEnd()}…`;
  if (!stop) return text;
  return text ? `${text}\n\n${stop}` : stop;
}

/** First name for the greeting (skips initials: "K. Ravi Kumar" → "Ravi"). */
export function firstNameOf(name: string): string {
  return displayFirstName(name);
}

// ---------------------------------------------------------------------------
// Standard templates and template references
// ---------------------------------------------------------------------------

export const BUILT_IN_META = {
  interview_invite: { title: "Interview invite", purpose: "update", description: "Invite people to an interview day with the date, time and place." },
  trade_test_reminder: { title: "Trade test reminder", purpose: "update", description: "Remind people who booked a trade test, with their entry pass." },
  documents_needed: { title: "Documents needed", purpose: "update", description: "Ask for missing documents with a private upload link." },
  medical_visa_update: { title: "Medical or visa update", purpose: "update", description: "A short update about the person's medical or visa step." },
  ticket_ready: { title: "Ticket ready", purpose: "update", description: "Tell the person their ticket is ready, with the travel date." },
  job_alert: { title: "Job alert", purpose: "job_alert", description: "A new opening that matches the person's trade. Ends with the STOP line." },
} as const satisfies Record<WhatsappBuiltInTemplate, { title: string; purpose: WhatsappTemplatePurpose; description: string }>;

export const BUILT_IN_KEYS = Object.keys(BUILT_IN_META) as [WhatsappBuiltInTemplate, ...WhatsappBuiltInTemplate[]];

/**
 * Shown on the template library and next to the message language while the hi and te standard texts in
 * worker-whatsapp.json have not had their native-speaker review. Remove it (and its uses) once they have.
 */
export const STANDARD_TRANSLATION_NOTE = "The Hindi and Telugu standard texts are still waiting for a native-speaker check.";

/** "interview_invite" for a standard template, "own:<uuid>" for one of ours. */
export type TemplateRef = WhatsappBuiltInTemplate | `own:${string}`;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidText(value: string): boolean {
  return UUID_RE.test(value);
}

export function isBuiltInKey(value: string): value is WhatsappBuiltInTemplate {
  return Object.hasOwn(BUILT_IN_META, value);
}

export function templateRefOf(row: { builtInKey: WhatsappBuiltInTemplate | null; templateId: string | null }): TemplateRef | null {
  if (row.builtInKey) return row.builtInKey;
  return row.templateId ? `own:${row.templateId}` : null;
}

export function parseTemplateRef(ref: string): { builtInKey: WhatsappBuiltInTemplate } | { templateId: string } | null {
  if (isBuiltInKey(ref)) return { builtInKey: ref };
  const id = ref.startsWith("own:") ? ref.slice(4) : "";
  return isUuidText(id) ? { templateId: id.toLowerCase() } : null;
}

/** The library page of a template: the key for a standard one, the id for ours. */
export function templatePath(ref: TemplateRef): string {
  return `${TEMPLATES_PATH}/${ref.startsWith("own:") ? ref.slice(4) : ref}`;
}

// ---------------------------------------------------------------------------
// Labels (English, Command Centre)
// ---------------------------------------------------------------------------

export const PURPOSE_LABELS = { update: "Update", job_alert: "Job alert" } as const satisfies Record<WhatsappTemplatePurpose, string>;
export const PURPOSE_TONE = { update: "info", job_alert: "brand" } as const satisfies Record<WhatsappTemplatePurpose, Tone>;
export const PURPOSE_HINTS = {
  update: "About the person's own application, booking or travel.",
  job_alert: "A new opening. Ends with the STOP line; people who turned off job alerts and under-18s are left out.",
} as const satisfies Record<WhatsappTemplatePurpose, string>;
export const PURPOSE_VALUES = Object.keys(PURPOSE_LABELS) as [WhatsappTemplatePurpose, ...WhatsappTemplatePurpose[]];

export const LANGUAGE_LABELS = { en: "English", hi: "Hindi", te: "Telugu" } as const satisfies Record<WhatsappLanguage, string>;
export const LANGUAGE_VALUES = Object.keys(LANGUAGE_LABELS) as [WhatsappLanguage, ...WhatsappLanguage[]];

export const BATCH_STATUS_LABELS = { open: "Open", closed: "Closed" } as const satisfies Record<WhatsappBatchStatus, string>;
export const BATCH_STATUS_TONE = { open: "info", closed: "neutral" } as const satisfies Record<WhatsappBatchStatus, Tone>;
export const BATCH_STATUS_VALUES = Object.keys(BATCH_STATUS_LABELS) as [WhatsappBatchStatus, ...WhatsappBatchStatus[]];

export const RECIPIENT_STATUS_LABELS = { to_send: "To send", sent: "Sent", skipped: "Skipped" } as const satisfies Record<WhatsappRecipientStatus, string>;
export const RECIPIENT_STATUS_TONE = { to_send: "warning", sent: "success", skipped: "neutral" } as const satisfies Record<WhatsappRecipientStatus, Tone>;

export const SKIP_REASON_LABELS = {
  no_whatsapp: "No WhatsApp on this number",
  wrong_number: "Wrong number",
  opted_out: "Replied STOP or asked us to stop",
  not_needed: "Not needed any more",
  other: "Other reason",
} as const satisfies Record<WhatsappSkipReason, string>;
export const SKIP_REASON_VALUES = Object.keys(SKIP_REASON_LABELS) as [WhatsappSkipReason, ...WhatsappSkipReason[]];

export const EXCLUSION_LABELS = {
  opted_out: "Opted out",
  no_phone: "No usable number",
  duplicate: "Same number as someone above",
  recently_sent: "Got this template recently",
  minor: "Under 18: no job alerts",
} as const satisfies Record<WhatsappExclusionReason, string>;
export const EXCLUSION_VALUES = Object.keys(EXCLUSION_LABELS) as [WhatsappExclusionReason, ...WhatsappExclusionReason[]];

export const SOURCE_LABELS = {
  requirement: "Requirement matches",
  poster: "Poster matches",
  shortlist: "Employer shortlist",
  slot: "People booked on a slot",
  returning: "Available returning workers",
  cv_filter: "Applicants list filter",
  batch: "An earlier batch",
  cv: "One CV",
} as const satisfies Record<WhatsappBatchSource, string>;
export const SOURCE_VALUES = Object.keys(SOURCE_LABELS) as [WhatsappBatchSource, ...WhatsappBatchSource[]];

export const OPT_OUT_SCOPE_LABELS = { all: "All WhatsApp messages", job_alerts: "Job alerts only" } as const satisfies Record<WhatsappOptOutScope, string>;
export const OPT_OUT_SCOPE_VALUES = Object.keys(OPT_OUT_SCOPE_LABELS) as [WhatsappOptOutScope, ...WhatsappOptOutScope[]];
/** The scope inside a sentence ("Opted out: all WhatsApp messages"), keeping the brand's capitals. */
export const OPT_OUT_SCOPE_PHRASES = { all: "all WhatsApp messages", job_alerts: "job alerts only" } as const satisfies Record<WhatsappOptOutScope, string>;

export const OPT_OUT_REASON_LABELS = {
  replied_stop: "Replied STOP",
  asked: "Asked us by phone or in person",
  wrong_number: "Wrong number",
} as const satisfies Record<WhatsappOptOutReason, string>;
export const OPT_OUT_REASON_VALUES = Object.keys(OPT_OUT_REASON_LABELS) as [WhatsappOptOutReason, ...WhatsappOptOutReason[]];

/** Tabs of the batch list and filters of the queue page. */
export const LIST_TABS = ["open", "closed"] as const satisfies readonly WhatsappBatchStatus[];
export const QUEUE_SHOWS = ["to_send", "sent", "skipped", "all"] as const;
export type QueueShow = (typeof QUEUE_SHOWS)[number];
export const QUEUE_SHOW_LABELS = { to_send: "To send", sent: "Sent", skipped: "Skipped", all: "All" } as const satisfies Record<QueueShow, string>;

export type PersonKind = "cv" | "profile" | "booking";
export const PERSON_KIND_LABELS = { cv: "CV", profile: "People Portal", booking: "Booking" } as const satisfies Record<PersonKind, string>;
export const PERSON_KINDS = Object.keys(PERSON_KIND_LABELS) as [PersonKind, ...PersonKind[]];

export function personKey(kind: PersonKind, id: string): string {
  return `${kind}:${id}`;
}

export function parsePersonKey(key: string): { kind: PersonKind; id: string } | null {
  const [kind, id, extra] = key.split(":");
  if (extra !== undefined || !kind || !id || !(PERSON_KINDS as string[]).includes(kind) || !isUuidText(id)) return null;
  return { kind: kind as PersonKind, id: id.toLowerCase() };
}

// ---------------------------------------------------------------------------
// Exclusions
// ---------------------------------------------------------------------------

export type PersonFlags = {
  /** No number we can normalise (or the account is no longer active). */
  noPhone: boolean;
  /** Someone earlier in the list has the same number. */
  duplicate: boolean;
  /** The widest of the opt-out list and the person's account settings for this number. */
  optOut: WhatsappOptOutScope | null;
  /** An under-18 People Portal profile. */
  minor: boolean;
  /** Template refs sent to this number within the repeat gap. */
  recentRefs: readonly string[];
};

/**
 * Why a person is left out of a batch with this template, or null. Order: no number, opted out of everything, opted
 * out of job alerts (job alerts only), under 18 (job alerts only), a repeated number, the same template recently.
 */
export function exclusionFor(flags: PersonFlags, template: { ref: string; purpose: WhatsappTemplatePurpose }): WhatsappExclusionReason | null {
  const jobAlert = template.purpose === "job_alert";
  if (flags.noPhone) return "no_phone";
  if (flags.optOut === "all") return "opted_out";
  if (jobAlert && flags.optOut === "job_alerts") return "opted_out";
  if (jobAlert && flags.minor) return "minor";
  if (flags.duplicate) return "duplicate";
  if (flags.recentRefs.includes(template.ref)) return "recently_sent";
  return null;
}

/** The scope a new STOP opt-out gets unless staff choose: everything for updates, job alerts for job alerts. */
export function defaultStopScope(purpose: WhatsappTemplatePurpose): WhatsappOptOutScope {
  return purpose === "job_alert" ? "job_alerts" : "all";
}

// ---------------------------------------------------------------------------
// Dates, titles and progress
// ---------------------------------------------------------------------------

/** Latin digits in every language, so dates and times read the same on every phone. */
const INTL_LOCALE = { en: "en-IN-u-nu-latn", hi: "hi-IN-u-nu-latn", te: "te-IN-u-nu-latn" } as const satisfies Record<WhatsappLanguage, string>;

/** "Saturday, 12 December 2026" in the message language (a calendar day, YYYY-MM-DD). Empty for a bad day. */
export function dateText(isoDate: string, language: WhatsappLanguage): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(INTL_LOCALE[language], { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

/** "9:30 am" style time in the message language ("HH:MM", 24-hour). Empty for a bad time. */
export function timeText(hhmm: string, language: WhatsappLanguage): string {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!m) return "";
  const d = new Date(Date.UTC(1970, 0, 1, Number(m[1]), Number(m[2])));
  return new Intl.DateTimeFormat(INTL_LOCALE[language], { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "UTC" }).format(d);
}

/** Start of the office day (Asia/Kolkata, no daylight saving) that holds `now`, as an instant. */
export function officeDayStart(now: Date = new Date()): Date {
  const offset = VENUE_UTC_OFFSET_MINUTES * 60_000;
  const local = now.getTime() + offset;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - offset);
}

/** "12 Dec" at the office (the default batch title). */
export function officeShortDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-IN-u-nu-latn", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(now.getTime() + VENUE_UTC_OFFSET_MINUTES * 60_000));
}

/** "Job alert · REQ-000123 · 12 Dec" (prefilled, editable). */
export function defaultBatchTitle(templateTitle: string, sourceShort: string, day: string): string {
  return [templateTitle, sourceShort, day]
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" · ")
    .slice(0, TITLE_MAX);
}

export type BatchCounts = { toSend: number; sent: number; skipped: number; opened: number };

/** "3 of 10 done (sent 2, skipped 1)". */
export function progressText(c: BatchCounts): string {
  const total = c.toSend + c.sent + c.skipped;
  return `${c.sent + c.skipped} of ${total} done (sent ${c.sent}, skipped ${c.skipped})`;
}

export function progressPercent(c: BatchCounts): number {
  const total = c.toSend + c.sent + c.skipped;
  return total ? Math.round(((c.sent + c.skipped) / total) * 100) : 0;
}

/** "2 opted out, 1 duplicate" for the excluded summary (only reasons with a count). */
export function excludedText(excluded: Partial<Record<WhatsappExclusionReason, number>>): string {
  return EXCLUSION_VALUES.flatMap((reason) => {
    const n = excluded[reason] ?? 0;
    return n > 0 ? [`${EXCLUSION_LABELS[reason]}: ${n}`] : [];
  }).join(" · ");
}

// ---------------------------------------------------------------------------
// Where a batch comes from (the URL contract of /admin/whatsapp/new)
// ---------------------------------------------------------------------------

export type CvFilterKey = (typeof CV_SUBMISSION_FILTER_KEYS)[number];
export type CvFilterParams = Partial<Record<CvFilterKey, string>>;

export type WhatsappFrom =
  | { kind: "requirement" | "poster" | "cv"; id: string }
  | { kind: "shortlist"; id: string; decision?: "interview" }
  | { kind: "slot" | "batch"; id: string; all?: boolean }
  | { kind: "returning"; country?: string }
  | { kind: "cv_filter"; filters: CvFilterParams };

/** Search params of the new-batch page for a source: from=<kind>:<id> plus the source's own flags. */
export function fromToSearch(from: WhatsappFrom): [string, string][] {
  switch (from.kind) {
    case "returning":
      return [["from", "returning"], ...(from.country ? [["country", from.country] as [string, string]] : [])];
    case "cv_filter":
      return [["from", "cv_filter"], ...CV_SUBMISSION_FILTER_KEYS.flatMap((k) => (from.filters[k] ? [[k, from.filters[k]] as [string, string]] : []))];
    case "shortlist":
      return [["from", `shortlist:${from.id}`], ...(from.decision ? [["decision", from.decision] as [string, string]] : [])];
    case "slot":
    case "batch":
      return [["from", `${from.kind}:${from.id}`], ...(from.all ? [["all", "1"] as [string, string]] : [])];
    default:
      return [["from", `${from.kind}:${from.id}`]];
  }
}

/** The link that starts a batch from a source (entry buttons on other pages, follow-up batches, the CV card). */
export function newBatchHref(from: WhatsappFrom): string {
  return `${NEW_BATCH_PATH}?${new URLSearchParams(fromToSearch(from)).toString()}`;
}

const ID_KINDS = ["requirement", "poster", "shortlist", "slot", "batch", "cv"] as const satisfies readonly WhatsappBatchSource[];

/** "requirement:<uuid>" → { kind, id }; "returning" / "cv_filter" → { kind, id: null }; anything else → null. */
export function parseFromKey(value: string | undefined): { kind: WhatsappBatchSource; id: string | null } | null {
  if (!value) return null;
  if (value === "returning" || value === "cv_filter") return { kind: value, id: null };
  const [kind, id, extra] = value.split(":");
  if (extra !== undefined || !kind || !id || !(ID_KINDS as readonly string[]).includes(kind) || !isUuidText(id)) return null;
  return { kind: kind as WhatsappBatchSource, id: id.toLowerCase() };
}

/** The id stored in whatsapp_batches.source_id (null for returning workers and the Applicants filters). */
export function sourceIdOf(from: WhatsappFrom): string | null {
  return "id" in from ? from.id : null;
}
