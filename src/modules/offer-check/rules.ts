import type { SupportTicketPriority } from "@/db/schema/operations";
import { LOCALE_LABELS, type Locale } from "@/i18n/config";
import { currencyMinorUnits, formatDate, formatMoney } from "@/lib/format";
import { roundDiv } from "@/modules/commercial/money";
import { BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";

import type { FlagAnswer, GulfCurrency, ItemAnswer, OfferAnswers, OfferAssessment, OfferFlagKey, OfferItemKey, OfferLinkKey, PublicRate } from "./types";

/**
 * Pure rules of the offer letter checker (client-safe, no data access): the route contract, the points an offer
 * should state, the warning-sign questions and how answers turn into red flags, the exchange-rate rules of the
 * take-home converter, and the English texts for staff (support ticket, WhatsApp summary). The worker's answers are
 * assessed here in the browser and again on the server when they are sent to our office.
 */

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export const OFFER_CHECK_PATH = "/check-my-offer";
export const OFFER_CHECK_ADMIN_PATH = "/admin/offer-check";
export const OFFER_CHECK_QUEUE_HREF = "/admin/support?category=offer_check";

/** The public page, in an explicit language when given (a saved language would otherwise win). */
export function offerCheckHref(lang?: Locale): string {
  return lang ? `${OFFER_CHECK_PATH}?lang=${lang}` : OFFER_CHECK_PATH;
}

/** Date the guidance on the page was last checked by our office (shown on the page and in its structured data). */
export const OFFER_CHECK_REVIEWED_ON = "2026-12-11";

// ---------------------------------------------------------------------------
// What an offer should state, and the warning signs
// ---------------------------------------------------------------------------

export const OFFER_ITEM_KEYS = [
  "employer_name",
  "job_title",
  "work_location",
  "basic_salary",
  "salary_currency",
  "allowances",
  "food",
  "accommodation",
  "transport",
  "working_hours",
  "overtime",
  "weekly_off",
  "annual_leave",
  "air_ticket",
  "medical_insurance",
  "contract_length",
  "probation",
  "visa_type",
  "costs_paid_by",
] as const;

export const ITEM_ANSWERS = ["clear", "unclear", "missing"] as const;

/** The points shown together on the page, in OFFER_ITEM_KEYS order. */
export const OFFER_ITEM_GROUPS = {
  job: ["employer_name", "job_title", "work_location"],
  pay: ["basic_salary", "salary_currency", "allowances"],
  living: ["food", "accommodation", "transport"],
  time: ["working_hours", "overtime", "weekly_off", "annual_leave", "air_ticket"],
  contract: ["medical_insurance", "contract_length", "probation", "visa_type", "costs_paid_by"],
} as const satisfies Record<string, readonly OfferItemKey[]>;

export const OFFER_FLAG_KEYS = ["fee_demanded", "worker_pays_costs", "passport_kept", "salary_differs", "visit_visa", "sign_today", "no_registration_shown", "unreadable_or_blank"] as const;

export const FLAG_ANSWERS = ["yes", "no", "not_sure"] as const;

/**
 * Pages the results may link to: only our safety pages and official Government of India sites (the eMigrate, MADAD,
 * cybercrime and PBSK sources of /before-you-fly, reused, never copied).
 */
export const OFFER_LINKS = {
  safeRecruitmentSigns: { path: "/safe-recruitment", hash: "warning-signs" },
  verifyAgent: { path: "/safe-recruitment", hash: "verify-agent" },
  verifyStaff: { path: "/verify-staff", hash: "check" },
  reportFake: { path: "/verify-staff", hash: "report" },
  emigrate: { url: BEFORE_YOU_FLY_SOURCES.emigrate.url },
  madad: { url: BEFORE_YOU_FLY_SOURCES.madad.url },
  cyber: { url: BEFORE_YOU_FLY_SOURCES.cyber.url },
  pbsk: { url: BEFORE_YOU_FLY_SOURCES.pbsk.url },
} as const satisfies Record<string, { path: string; hash: string } | { url: string }>;

export const OFFER_LINK_KEYS = Object.keys(OFFER_LINKS) as OfferLinkKey[];

/** Address of a link: our own pages in the page language (they all take ?lang=), official sites as they are. */
export function offerLinkHref(key: OfferLinkKey, lang: Locale): string {
  const target: { path: string; hash: string } | { url: string } = OFFER_LINKS[key];
  return "url" in target ? target.url : `${target.path}?lang=${lang}#${target.hash}`;
}

export function isOfficialLink(key: OfferLinkKey): boolean {
  return "url" in OFFER_LINKS[key];
}

type FlagRule = {
  /** Answers that make this a red flag. */
  red: readonly FlagAnswer[];
  /** Answers that make it worth checking. */
  check: readonly FlagAnswer[];
  links: readonly OfferLinkKey[];
  /** A red flag here makes the ticket high priority. */
  highPriority: boolean;
};

/**
 * Most questions describe a danger, so "yes" is a red flag. no_registration_shown asks whether the agent HAS shown
 * an eMigrate registration number, so "no" is the red flag. "Not sure" is always worth checking.
 */
export const FLAG_RULES: Record<OfferFlagKey, FlagRule> = {
  fee_demanded: { red: ["yes"], check: ["not_sure"], links: ["reportFake", "verifyStaff", "safeRecruitmentSigns", "cyber"], highPriority: true },
  worker_pays_costs: { red: ["yes"], check: ["not_sure"], links: ["safeRecruitmentSigns", "emigrate"], highPriority: true },
  passport_kept: { red: ["yes"], check: ["not_sure"], links: ["madad", "pbsk"], highPriority: true },
  salary_differs: { red: ["yes"], check: ["not_sure"], links: ["safeRecruitmentSigns"], highPriority: false },
  visit_visa: { red: ["yes"], check: ["not_sure"], links: ["safeRecruitmentSigns", "emigrate"], highPriority: true },
  sign_today: { red: ["yes"], check: ["not_sure"], links: ["safeRecruitmentSigns"], highPriority: false },
  no_registration_shown: { red: ["no"], check: ["not_sure"], links: ["verifyAgent", "emigrate"], highPriority: false },
  unreadable_or_blank: { red: ["yes"], check: ["not_sure"], links: ["safeRecruitmentSigns"], highPriority: false },
};

/** Staff-facing (English) names of the offer points; the public page uses the offer-check catalogue. */
export const ITEM_ADMIN_LABELS: Record<OfferItemKey, string> = {
  employer_name: "Employer's company name",
  job_title: "Job title",
  work_location: "Country and city of work",
  basic_salary: "Basic monthly salary",
  salary_currency: "Salary currency",
  allowances: "Allowances",
  food: "Food",
  accommodation: "Accommodation",
  transport: "Transport",
  working_hours: "Working hours",
  overtime: "Overtime pay",
  weekly_off: "Weekly day off",
  annual_leave: "Annual leave",
  air_ticket: "Air ticket",
  medical_insurance: "Medical insurance",
  contract_length: "Contract length",
  probation: "Probation period",
  visa_type: "Type of visa",
  costs_paid_by: "Who pays visa, medical, ticket and recruitment costs",
};

/** Staff-facing (English) wording of each warning sign when it is a red flag. */
export const FLAG_ADMIN_LABELS: Record<OfferFlagKey, string> = {
  fee_demanded: "Someone asked the worker to pay money for the job, visa or offer letter",
  worker_pays_costs: "The offer makes the worker pay visa, ticket, medical or recruitment costs",
  passport_kept: "Someone said they will keep the worker's passport",
  salary_differs: "The salary in the letter differs from what the worker was told",
  visit_visa: "The worker is asked to travel on a visit or tourist visa to work",
  sign_today: "The worker is pushed to sign today or before reading it",
  no_registration_shown: "The agent has not shown an eMigrate registration number",
  unreadable_or_blank: "The letter is in a language the worker cannot read, or has blank spaces",
};

/** Read the answers into red flags, things to check and what the offer leaves out; every list keeps the tuple order. */
export function assessOffer(answers: OfferAnswers): OfferAssessment {
  const red: OfferFlagKey[] = [];
  const check: OfferFlagKey[] = [];
  const unansweredFlags: OfferFlagKey[] = [];
  for (const key of OFFER_FLAG_KEYS) {
    const answer = answers.flags[key];
    if (!answer) unansweredFlags.push(key);
    else if (FLAG_RULES[key].red.includes(answer)) red.push(key);
    else if (FLAG_RULES[key].check.includes(answer)) check.push(key);
  }
  const missing: OfferItemKey[] = [];
  const unclear: OfferItemKey[] = [];
  const unanswered: OfferItemKey[] = [];
  let clearCount = 0;
  for (const key of OFFER_ITEM_KEYS) {
    const answer: ItemAnswer | undefined = answers.items[key];
    if (answer === "clear") clearCount += 1;
    else if (answer === "unclear") unclear.push(key);
    else if (answer === "missing") missing.push(key);
    else unanswered.push(key);
  }
  const open = missing.length + unclear.length + check.length + unanswered.length + unansweredFlags.length;
  const verdict = red.length ? "red_flags" : open ? "ask_first" : "all_written";
  return { red, check, missing, unclear, unanswered, unansweredFlags, clearCount, total: OFFER_ITEM_KEYS.length, verdict };
}

/** True when nothing at all was answered. */
export function isEmptyAssessment(a: OfferAssessment): boolean {
  return a.unanswered.length === a.total && a.unansweredFlags.length === OFFER_FLAG_KEYS.length;
}

/** A ticket is high priority when any red flag marked highPriority is present. */
export function offerPriority(a: OfferAssessment): SupportTicketPriority {
  return a.red.some((key) => FLAG_RULES[key].highPriority) ? "high" : "normal";
}

// ---------------------------------------------------------------------------
// Take-home converter
// ---------------------------------------------------------------------------

export const GULF_CURRENCIES = ["AED", "SAR", "QAR", "OMR", "KWD", "BHD"] as const;

export function isGulfCurrency(value: unknown): value is GulfCurrency {
  return typeof value === "string" && (GULF_CURRENCIES as readonly string[]).includes(value);
}

/** Rupees for one unit x 10,000: from 1 rupee to 1,000 rupees, at most 4 decimals. */
export const RATE_BOUNDS = { min: 10_000, max: 10_000_000 } as const;
/** A rate set more than this many days ago gets an "old rate" note. */
export const OFFER_RATE_OLD_DAYS = 30;
/** Largest monthly amount (major units) each converter field, the converter's take-home and the sent salary accept. */
export const MAX_MONTHLY_AMOUNT = 100_000;
/** offer_check.keep_days: default and bounds (days after a check is resolved or closed). */
export const OFFER_KEEP_DAYS = { default: 180, min: 30, max: 730 } as const;

const DAY_MS = 86_400_000;
const RATE_INPUT = /^(\d{1,4})(?:\.(\d{1,4}))?$/;

/** "22.7512" -> 227512; null for anything that is not 1 to 1000 rupees with at most 4 decimals. */
export function parseRateInput(raw: string): number | null {
  const m = RATE_INPUT.exec(raw.trim());
  if (!m) return null;
  const rateE4 = Number(m[1]) * 10_000 + Number((m[2] ?? "").padEnd(4, "0"));
  return rateE4 >= RATE_BOUNDS.min && rateE4 <= RATE_BOUNDS.max ? rateE4 : null;
}

function isRateE4(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= RATE_BOUNDS.min && value <= RATE_BOUNDS.max;
}

/** 227500 -> "22.75", 227512 -> "22.7512": the value for the admin input (no grouping, at least 2 decimals). */
export function rateInputValue(rateE4: number): string {
  const rupees = Math.trunc(rateE4 / 10_000);
  const decimals = String(rateE4 % 10_000).padStart(4, "0").replace(/0{1,2}$/, "");
  return `${rupees}.${decimals}`;
}

/** "₹22.75" / "₹22.7512" in the reader's number format. */
export function formatRateInr(rateE4: number, intlLocale = "en-IN"): string {
  return new Intl.NumberFormat(intlLocale, { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(rateE4 / 10_000);
}

/** The stored setting as usable rates: unknown currencies, out-of-range values and bad dates are dropped; AED..BHD order. */
export function usableRates(setting: unknown): PublicRate[] {
  if (!setting || typeof setting !== "object" || Array.isArray(setting)) return [];
  const stored = setting as Record<string, unknown>;
  return GULF_CURRENCIES.flatMap((currency) => {
    const entry = stored[currency];
    if (!entry || typeof entry !== "object") return [];
    const { rateE4, setAt } = entry as { rateE4?: unknown; setAt?: unknown };
    if (!isRateE4(rateE4) || typeof setAt !== "string" || Number.isNaN(Date.parse(setAt))) return [];
    return [{ currency, rateE4, setAt }];
  });
}

/** More than OFFER_RATE_OLD_DAYS days since the rate was set. */
export function isRateOld(setAt: string, now: Date = new Date()): boolean {
  return now.getTime() - Date.parse(setAt) > OFFER_RATE_OLD_DAYS * DAY_MS;
}

/** Basic + fixed allowances - own costs, all in the one currency (minor units). Never mixes currencies. */
export function takeHome(input: { basicMinor: number; allowancesMinor: number; costsMinor: number }): { totalMinor: number; negative: boolean } {
  const totalMinor = input.basicMinor + input.allowancesMinor - input.costsMinor;
  return { totalMinor, negative: totalMinor < 0 };
}

/**
 * An amount in a Gulf currency (minor units) as rupees at the given rate, rounded to the nearest 100 rupees and
 * returned in paise for formatMoney(x, "INR"). Integer maths (BigInt), so no float drift; null for a negative or
 * non-integer amount.
 */
export function approxInrMinor(amountMinor: number, currency: GulfCurrency, rateE4: number): number | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0 || !isRateE4(rateE4)) return null;
  // rupees = amountMinor / 10^units * rateE4 / 10^4, counted in hundreds of rupees (rounded half up).
  const hundreds = roundDiv(BigInt(amountMinor) * BigInt(rateE4), BigInt(10 ** currencyMinorUnits(currency) * 10_000 * 100));
  return Number(hundreds) * 100 * 100;
}

/** MAX_MONTHLY_AMOUNT in the currency's minor units. */
export function maxMonthlyMinor(currency: GulfCurrency): number {
  return MAX_MONTHLY_AMOUNT * 10 ** currencyMinorUnits(currency);
}

/** "1,500.5" / "1500.50" typed in a converter field -> minor units; null when empty, invalid or over the limit. */
export function parseAmountInput(raw: string, currency: GulfCurrency): number | null {
  const value = raw.trim().replace(/,/g, "");
  const decimals = currencyMinorUnits(currency);
  const m = new RegExp(`^(\\d{1,6})(?:\\.(\\d{1,${decimals}}))?$`).exec(value);
  if (!m) return null;
  const minor = Number(m[1]) * 10 ** decimals + Number((m[2] ?? "").padEnd(decimals, "0"));
  return minor <= maxMonthlyMinor(currency) ? minor : null;
}

/** Minor units -> the decimal string the send form posts ("1600.00"). */
export function minorToAmountInput(minor: number, currency: GulfCurrency): string {
  return (minor / 10 ** currencyMinorUnits(currency)).toFixed(currencyMinorUnits(currency));
}

// ---------------------------------------------------------------------------
// English texts for staff and for the WhatsApp share
// ---------------------------------------------------------------------------

export const OFFER_SUMMARY_MAX = 1500;
export const OFFER_COMMENT_MAX = 1000;
export const OFFER_EMPLOYER_MAX = 120;
export const OFFER_NAME_MAX = 80;
const SUBJECT_MAX = 200;

/** Send to our office: per network, per guest phone and per signed-in account. */
export const SEND_LIMITS = {
  ip: { limit: 3, windowSeconds: 3600 },
  ipDay: { limit: 10, windowSeconds: 86_400 },
  phone: { limit: 3, windowSeconds: 86_400 },
  user: { limit: 5, windowSeconds: 3600 },
} as const satisfies Record<string, { limit: number; windowSeconds: number }>;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function plural(n: number, one: string, other: string): string {
  return `${n} ${n === 1 ? one : other}`;
}

function itemList(keys: readonly OfferItemKey[]): string {
  return keys.map((k) => ITEM_ADMIN_LABELS[k]).join(", ");
}

/**
 * The short English summary for "Share on WhatsApp" (our office reads English). Holds no contact details; at most
 * OFFER_SUMMARY_MAX characters so the wa.me link stays short.
 */
export function offerSummaryText(a: OfferAssessment, extras: { takeHome?: string | null } = {}): string {
  const lines = ["Hello Venkat Sai, I checked my job offer on your website.", `Written clearly: ${a.clearCount} of ${a.total}`];
  if (a.red.length) lines.push(`Red flags: ${a.red.map((k) => FLAG_ADMIN_LABELS[k]).join("; ")}`);
  if (a.check.length) lines.push(`Not sure: ${a.check.map((k) => FLAG_ADMIN_LABELS[k]).join("; ")}`);
  if (a.missing.length) lines.push(`Not written: ${itemList(a.missing)}`);
  if (a.unclear.length) lines.push(`Not clear: ${itemList(a.unclear)}`);
  if (extras.takeHome) lines.push(`Take-home: ${extras.takeHome}`);
  lines.push("Please help me check this offer.");
  return clip(lines.join("\n"), OFFER_SUMMARY_MAX);
}

export type OfferTicketFacts = {
  assessment: OfferAssessment;
  locale: Locale;
  /** How the worker is reached: their account (reply on the request), their account plus a phone they typed for a call, or the phone a guest gave with consent. */
  contact: "account" | "accountPhone" | "phone";
  employerName?: string | null;
  comment?: string | null;
  /** The converter's monthly take-home, with the rate in use when it was sent (null when none is set). */
  salary?: { amountMinor: number; currency: GulfCurrency; rate: PublicRate | null } | null;
};

const CONTACT_LINES: Record<OfferTicketFacts["contact"], string> = {
  account: "Signed-in account (reply on the support request)",
  accountPhone: "Signed-in account; asked for a call on the phone number given, and agreed to be called or messaged on WhatsApp about this offer",
  phone: "Phone number given; agreed to be called or messaged on WhatsApp about this offer",
};

function salaryLine(salary: NonNullable<OfferTicketFacts["salary"]>): string {
  const amount = formatMoney(salary.amountMinor, salary.currency);
  const inr = salary.rate ? approxInrMinor(salary.amountMinor, salary.currency, salary.rate.rateE4) : null;
  if (!salary.rate || inr === null) return `Monthly take-home typed by the worker: ${amount} (no exchange rate set)`;
  return `Monthly take-home typed by the worker: ${amount} (about ${formatMoney(inr, "INR")} at 1 ${salary.currency} = ${formatRateInr(salary.rate.rateE4)}, rate set ${formatDate(salary.rate.setAt)})`;
}

/**
 * The support ticket of a sent check (English for staff). The subject holds only counts (it stays after the keep
 * period); the first message has labelled lines, only for what was given, then the worker's own note.
 */
export function composeOfferCheckTicket(facts: OfferTicketFacts): { subject: string; message: string; priority: SupportTicketPriority } {
  const a = facts.assessment;
  const subject = clip(`Offer letter check: ${plural(a.red.length, "red flag", "red flags")}, ${a.clearCount} of ${a.total} written clearly`, SUBJECT_MAX);
  const lines = ["Sent from the offer letter checker (/check-my-offer).", `Worker's language: ${LOCALE_LABELS[facts.locale].english}`, `Contact: ${CONTACT_LINES[facts.contact]}`, "Consent to contact: Yes"];
  const employer = facts.employerName?.trim();
  if (employer) lines.push(`Employer named in the offer: ${clip(employer, OFFER_EMPLOYER_MAX)}`);
  if (facts.salary) lines.push(salaryLine(facts.salary));
  lines.push("");
  lines.push(a.red.length ? `Red flags (${a.red.length}):` : "Red flags: none");
  for (const k of a.red) lines.push(`- ${FLAG_ADMIN_LABELS[k]}`);
  if (a.check.length) {
    lines.push(`Worker not sure (${a.check.length}):`);
    for (const k of a.check) lines.push(`- ${FLAG_ADMIN_LABELS[k]}`);
  }
  if (a.missing.length) lines.push(`Not written in the offer (${a.missing.length}): ${itemList(a.missing)}`);
  if (a.unclear.length) lines.push(`Written, but not clear (${a.unclear.length}): ${itemList(a.unclear)}`);
  lines.push(`Written clearly: ${a.clearCount} of ${a.total}`);
  if (a.unanswered.length || a.unansweredFlags.length) {
    lines.push(`Not answered: ${plural(a.unanswered.length, "offer point", "offer points")}, ${plural(a.unansweredFlags.length, "warning-sign question", "warning-sign questions")}`);
  }
  const comment = facts.comment?.trim();
  const message = comment ? `${lines.join("\n")}\n\nWorker's note:\n${clip(comment, OFFER_COMMENT_MAX)}` : lines.join("\n");
  return { subject, message, priority: offerPriority(a) };
}
