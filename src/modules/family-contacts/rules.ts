/**
 * Family contacts of workers abroad: constants and pure rules (client-safe; no server imports).
 * The enum arrays are copies of the schema arrays in src/db/schema/worker-family-contacts.ts, so client components do
 * not pull in Drizzle; rules.test.ts checks that the copies stay equal.
 */
import { intlLocale } from "@/components/jobs/labels";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type {
  FamilyConsentSource,
  FamilyContactChannel,
  FamilyContactLanguage,
  FamilyMessageKind,
  FamilyMessageRoute,
  FamilyMessageStatus,
  FamilyRelation,
} from "@/db/schema/worker-family-contacts";

/** At most two family contacts per CV (also enforced in the database: slot 1 or 2, unique per CV). */
export const MAX_FAMILY_CONTACTS = 2;
/** Contacts can be added from the Visa stage: before that most candidates do not travel. */
export const FAMILY_CONTACT_CV_STATUSES = ["visa", "ticket", "departed"] as const satisfies readonly CvSubmissionStatus[];
/** Version of the consent wording (worker-family catalogue, form.consent). Change it whenever the wording changes. */
export const FAMILY_CONSENT_VERSION = "2026-12-04";
/** Safe check-ins answered in the last few days get a family message (older answers are old news). */
export const SYNC_WINDOW_DAYS = 3;
/** A family can report "We cannot reach them" once a day. */
export const REPORT_COOLDOWN_HOURS = 24;
/** CVs that leave the travel stages lose their family contacts after this many days. */
export const NOT_TRAVELLING_GRACE_DAYS = 30;
/** Settings, Recruitment: family_contacts.keep_days (default and bounds, mirrored in the settings catalog). */
export const DEFAULT_KEEP_DAYS = 730;
export const KEEP_DAYS_MIN = 90;
export const KEEP_DAYS_MAX = 1095;
/** The single staff queue for urgent help (help_requests); family reports land there. */
export const HELP_QUEUE_PATH = "/admin/help-requests";
/** Staff send family messages from here. */
export const FAMILY_QUEUE_PATH = "/admin/family-contacts";

export const FAMILY_RELATION_VALUES = ["wife", "husband", "mother", "father", "son", "daughter", "brother", "sister", "other_relative", "friend"] as const satisfies readonly FamilyRelation[];
export const FAMILY_CHANNEL_VALUES = ["whatsapp", "sms"] as const satisfies readonly FamilyContactChannel[];
export const FAMILY_LANGUAGE_VALUES = ["en", "hi", "te"] as const satisfies readonly FamilyContactLanguage[];
export const FAMILY_CONSENT_SOURCE_VALUES = ["talent_portal", "checkin_page", "staff"] as const satisfies readonly FamilyConsentSource[];
export const FAMILY_MESSAGE_KIND_VALUES = ["welcome", "checkin_safe"] as const satisfies readonly FamilyMessageKind[];
export const FAMILY_MESSAGE_ROUTE_VALUES = ["sms_auto", "staff_whatsapp"] as const satisfies readonly FamilyMessageRoute[];
export const FAMILY_MESSAGE_STATUS_VALUES = ["to_send", "sent", "cancelled"] as const satisfies readonly FamilyMessageStatus[];

/** Where the worker gave consent, completing "Consent given <date> …" (staff wording; the Command Centre is English). */
export const FAMILY_CONSENT_SOURCE_LABELS: Record<FamilyConsentSource, string> = {
  talent_portal: "in the worker's People Portal account",
  checkin_page: "on the worker's check-in page",
  staff: "to staff",
};

const DAY_MS = 86_400_000;
/** "K", "K." or "K.V.": a single letter, or letters each followed by a dot. */
const INITIAL = /^(\p{L}|(\p{L}\.)+)$/u;

/**
 * The first name shown to a family: the first word that is not an initial ("K. Ramesh" → "Ramesh", "B Srinivas Rao"
 * → "Srinivas"). A name made only of initials keeps its first word.
 */
export function displayFirstName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.find((w) => !INITIAL.test(w)) ?? words[0] ?? name.trim();
}

/** True for the CV stages at which family contacts can be added (Visa, Ticket, Departed). */
export function isFamilyStatus(status: string | null | undefined): status is (typeof FAMILY_CONTACT_CV_STATUSES)[number] {
  return (FAMILY_CONTACT_CV_STATUSES as readonly string[]).includes(status ?? "");
}

/** The free slot for a new contact (1 first), or null when both are taken. */
export function nextFreeSlot(taken: readonly number[]): 1 | 2 | null {
  if (!taken.includes(1)) return 1;
  if (!taken.includes(2)) return 2;
  return null;
}

/** WhatsApp always goes through staff (click-to-chat); SMS is automatic only when automatic SMS is available. */
export function chooseRoute(channel: FamilyContactChannel, autoSms: boolean): FamilyMessageRoute {
  return channel === "sms" && autoSms ? "sms_auto" : "staff_whatsapp";
}

/** Automatic SMS needs the SMS switch on and, in production, a real provider (the dev provider only fills the dev outbox). */
export function autoSmsAllowed(args: { smsSwitchOn: boolean; smsProvider: string; production: boolean }): boolean {
  return args.smsSwitchOn && (!args.production || args.smsProvider !== "dev");
}

export type RetentionVerdict = "keep" | "after_travel" | "not_travelling";

/**
 * Whether a CV's family contacts are kept: deleted `keepDays` after the CV's last travel stage (Visa, Ticket or
 * Departed: a plan that stalls at Visa or Ticket is bounded too), and NOT_TRAVELLING_GRACE_DAYS after a CV leaves the
 * travel stages. The stage date is statusChangedAt, else when the CV was received.
 */
export function retentionVerdict(args: { status: CvSubmissionStatus; statusChangedAt: Date | null; createdAt: Date; now: Date; keepDays: number }): RetentionVerdict {
  const since = (args.statusChangedAt ?? args.createdAt).getTime();
  const age = args.now.getTime() - since;
  if (isFamilyStatus(args.status)) return age > args.keepDays * DAY_MS ? "after_travel" : "keep";
  return age > NOT_TRAVELLING_GRACE_DAYS * DAY_MS ? "not_travelling" : "keep";
}

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** The WhatsApp / SMS text in the family's language (worker-family catalogue, message.*). */
export function familyMessageText(t: Translate, kind: FamilyMessageKind, args: { familyName: string; workerName: string; date?: string; url: string }): string {
  const vars = { familyName: args.familyName.trim(), workerName: args.workerName, date: args.date ?? "", url: args.url };
  return kind === "welcome" ? t("message.welcome", vars) : t("message.checkinSafe", vars);
}

/** Country name in the page language (Intl.DisplayNames), else the stored English name, else the code. */
export function countryLabel(code: string | null | undefined, fallbackName: string | null | undefined, locale: string): string | null {
  if (!code) return fallbackName ?? null;
  try {
    return new Intl.DisplayNames([intlLocale(locale)], { type: "region", fallback: "none" }).of(code.toUpperCase()) ?? fallbackName ?? code;
  } catch {
    return fallbackName ?? code;
  }
}

/** "Lakshmi (Mother)": how staff see the person who reported (also for the help queue). */
export function familyReporterLabel(name: string, relationLabel: string): string {
  return `${name.trim()} (${relationLabel})`;
}

/** Calendar date (YYYY-MM-DD) of a moment in a time zone, for SMS template data. */
export function isoDateIn(value: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(value);
}
