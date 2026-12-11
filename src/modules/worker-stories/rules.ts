/**
 * Worker stories — limits, paths, labels and pure rules (client-safe: the worker form, the staff forms, the service
 * and the public pages share them). Staff wording is English; worker wording lives in the `worker-story` catalogue.
 *
 * The key guarantees live here so they can be unit-tested:
 *   - displayNameFor: the public name is made from the CV name (first name or initials), never typed by anyone
 *   - isTypoOnlyEdit / changesNumbers: a staff "typo" fix may change slips of the keyboard only, never a number, an
 *     amount, a negation or a meaningful word (a one-letter slip that makes another word, hate → have, cannot be told
 *     apart without a dictionary: staff are told to fix spelling only)
 *   - addsNumbers: a suggested wording may remove numbers but never add or change them
 *   - nextStoryStatus: the only status changes there are
 *   - isPubliclyVisible: approved + consented + placed on that page
 */
import type { WorkerStoryLocale, WorkerStoryNameStyle, WorkerStoryStatus, WorkerStoryText } from "@/db/schema/worker-stories";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import { firstNameOf } from "@/modules/worker-reviews/schemas";

import type { StoryViewTarget } from "./types";

/** Same values as the schema's lists (type-only imports keep Drizzle out of client bundles). */
export const STORY_LOCALES = ["en", "hi", "te"] as const satisfies readonly WorkerStoryLocale[];
export const STORY_NAME_STYLES = ["first_name", "initials"] as const satisfies readonly WorkerStoryNameStyle[];

/** Version of the consent text shown with the form (stored on the row and in consent_records). */
export const STORY_CONSENT_VERSION = "2026-12";

export const STORY_MIN = 20;
export const STORY_MAX = 1500;
export const STORY_PART_MAX = 500;
export const STORY_NAME_MAX = 40;
export const STORY_TRADE_MAX = 120;
export const STORY_STAFF_NOTE_MAX = 500;
/** The browser shrinks photos to this size; the request stays under the 4.5 MB body limit (policy limit 4 MB). */
export const STORY_PHOTO_MAX_BYTES = 3_500_000;
export const STORY_PHOTO_MAX_SIDE = 1600;
export const STORY_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
/** Public /stories page size. */
export const STORIES_PAGE_SIZE = 12;
/** Stories on a trade or country page. */
export const STORIES_SECTION_LIMIT = 3;
/** The check-in page offers the story card from this day mark on (or when the CV already has a story). */
export const STORY_CHECKIN_MIN_DAY = 30;

export const STORIES_PATH = "/stories";
export const STORIES_SUBMIT_PATH = "/stories/submit";
export const TALENT_STORY_PATH = "/talent/story";
export const STORIES_ADMIN_PATH = "/admin/reviews/stories";

export const storyPhotoPath = (storyId: string, variant: "thumb" | "md" = "md") => `${STORIES_PATH}/photo/${storyId}?variant=${variant}`;
export const storyAdminPath = (storyId: string) => `${STORIES_ADMIN_PATH}/${storyId}`;
export const storyAnchor = (storyId: string) => `story-${storyId}`;

export function checkinStoryPath(code: string, lang?: string): string {
  return `/checkin/${code}/story${lang ? `?lang=${lang}` : ""}`;
}

// ---------------------------------------------------------------------------
// Statuses, tabs and labels (staff, English)
// ---------------------------------------------------------------------------

export const STORY_STATUS_LABELS = {
  pending: "To approve",
  awaiting_worker: "Waiting for the worker",
  approved: "Approved",
  rejected: "Not shown",
  withdrawn: "Removed by the worker",
} as const satisfies Record<WorkerStoryStatus, string>;

export const STORY_STATUS_TONE = {
  pending: "warning",
  awaiting_worker: "info",
  approved: "success",
  rejected: "neutral",
  withdrawn: "neutral",
} as const satisfies Record<WorkerStoryStatus, string>;

export const STORY_SOURCE_LABELS = { talent_portal: "People Portal", checkin_link: "Check-in link" } as const;

export const STORY_LOCALE_NAMES: Record<WorkerStoryLocale, string> = { en: "English", hi: "Hindi", te: "Telugu" };

/** Tabs of /admin/reviews/stories (?tab=…). */
export const STORY_TABS = ["pending", "waiting", "live", "approved_hidden", "closed"] as const;
export type StoryTab = (typeof STORY_TABS)[number];
export const STORY_TAB_LABELS: Record<StoryTab, string> = {
  pending: "To approve",
  waiting: "Waiting for worker",
  live: "On the website",
  approved_hidden: "Approved, not shown",
  closed: "Not shown",
};

export function isStoryTab(value: unknown): value is StoryTab {
  return typeof value === "string" && (STORY_TABS as readonly string[]).includes(value);
}

/** Every status change there is. Staff: approve, reject, propose. Worker: accept/decline wording, withdraw. Task: expire. */
export const STORY_DECISIONS = ["approve", "reject", "propose", "accept_wording", "decline_wording", "expire_wording", "withdraw"] as const;
export type StoryDecision = (typeof STORY_DECISIONS)[number];

const TRANSITIONS: Record<StoryDecision, { from: readonly WorkerStoryStatus[]; to: WorkerStoryStatus }> = {
  // Approve also undoes a rejection.
  approve: { from: ["pending", "rejected"], to: "approved" },
  // Reject also takes an approved story down, or closes a suggestion the worker has not answered.
  reject: { from: ["pending", "awaiting_worker", "approved"], to: "rejected" },
  // A wording change can only be suggested before the story was ever approved.
  propose: { from: ["pending"], to: "awaiting_worker" },
  accept_wording: { from: ["awaiting_worker"], to: "approved" },
  decline_wording: { from: ["awaiting_worker"], to: "pending" },
  expire_wording: { from: ["awaiting_worker"], to: "pending" },
  withdraw: { from: ["pending", "awaiting_worker", "approved", "rejected"], to: "withdrawn" },
};

/** The status after a decision, or null when it does not apply (someone else already changed the story). */
export function nextStoryStatus(current: WorkerStoryStatus, decision: StoryDecision): WorkerStoryStatus | null {
  const t = TRANSITIONS[decision];
  return t.from.includes(current) ? t.to : null;
}

export type StoryPlacementFlags = {
  status: WorkerStoryStatus;
  consentToPublish: boolean;
  onStoriesPage: boolean;
  onTradePage: boolean;
  tradeSlug: string | null;
  onCountryPage: boolean;
  countryCode: string | null;
};

export type StoryPlacement = { kind: "stories" } | { kind: "trade"; slug: string } | { kind: "country"; code: string };

/** Placed anywhere (any page), or on one page when `placement` is given. Approved and consented only. */
export function isPubliclyVisible(row: StoryPlacementFlags, placement?: StoryPlacement): boolean {
  if (row.status !== "approved" || !row.consentToPublish) return false;
  if (!placement) return row.onStoriesPage || (row.onTradePage && Boolean(row.tradeSlug)) || (row.onCountryPage && Boolean(row.countryCode));
  switch (placement.kind) {
    case "stories":
      return row.onStoriesPage;
    case "trade":
      return row.onTradePage && row.tradeSlug === placement.slug;
    case "country":
      return row.onCountryPage && row.countryCode !== null && row.countryCode.toUpperCase() === placement.code.toUpperCase();
  }
}

/** The staff tab a story is listed under. */
export function storyTabOf(row: StoryPlacementFlags): StoryTab {
  switch (row.status) {
    case "pending":
      return "pending";
    case "awaiting_worker":
      return "waiting";
    case "approved":
      return isPubliclyVisible(row) ? "live" : "approved_hidden";
    default:
      return "closed";
  }
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

function firstGrapheme(word: string): string {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const first = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word)[Symbol.iterator]().next();
    if (!first.done) return first.value.segment;
  }
  return Array.from(word)[0] ?? "";
}

/** "Ravi Kumar Reddy" → "R. K. R.", "K. Ravi Kumar" → "K. R. K." (at most three letters). */
export function initialsOf(fullName: string): string {
  const words = fullName
    .trim()
    .split(/\s+/u)
    .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu, ""))
    .filter(Boolean);
  return words
    .slice(0, 3)
    .map((w) => `${firstGrapheme(w).toLocaleUpperCase("en-IN")}.`)
    .join(" ");
}

/**
 * The name shown with a story, made from the CV name in the style the worker chose (never typed by the worker or by
 * staff). Empty when the CV has no usable name.
 */
export function displayNameFor(cvName: string, style: WorkerStoryNameStyle): string {
  const value = style === "initials" ? initialsOf(cvName) : firstNameOf(cvName);
  return value.slice(0, STORY_NAME_MAX).trim();
}

// ---------------------------------------------------------------------------
// Texts: typo-only edits and numbers
// ---------------------------------------------------------------------------

export const STORY_PARTS = ["story", "helped", "advice"] as const;
export type StoryPart = (typeof STORY_PARTS)[number];

/** Devanagari and Telugu digits count as the same numbers as 0-9. */
function asciiDigits(text: string): string {
  return text.replace(/[०-९౦-౯]/gu, (d) => String((d.codePointAt(0)! - (d >= "౦" ? 0x0c66 : 0x0966)) % 10));
}

const NUMBER = /\p{Nd}+(?:[.,]\p{Nd}+)*/gu;
const CURRENCY = /(?:₹|\$|€|£|\b(?:rs|inr|aed|sar|qar|kwd|omr|bhd|usd|dirhams?|riyals?|rials?|dinars?|rupees?)\b|रुपये|रुपए|रुपया|రూపాయ\p{M}*\p{L}*|దిర్హామ\p{M}*\p{L}*|రియాల\p{M}*\p{L}*)/giu;

/** Numbers ("1,500" → "1500") and currency words in a text, as a sorted list (amount tokens). */
export function numbersIn(text: string | null | undefined): string[] {
  if (!text) return [];
  const plain = asciiDigits(text);
  const numbers = (plain.match(NUMBER) ?? []).map((n) => n.replace(/,/g, ""));
  const currencies = (plain.match(CURRENCY) ?? []).map((c) => c.toLowerCase().replace(/s$/u, ""));
  return [...numbers, ...currencies].sort();
}

function multisetEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** True when any number or amount token was added, removed or changed. */
export function changesNumbers(before: string | null | undefined, after: string | null | undefined): boolean {
  return !multisetEqual(numbersIn(before), numbersIn(after));
}

/** True when `after` has a number or amount token that `before` does not have (removing one is allowed). */
export function addsNumbers(before: string | null | undefined, after: string | null | undefined): boolean {
  const left = numbersIn(before);
  for (const token of numbersIn(after)) {
    const at = left.indexOf(token);
    if (at < 0) return true;
    left.splice(at, 1);
  }
  return false;
}

const MONEY = /(?:₹|\b(?:rs\.?|inr|aed|sar|qar|kwd|omr|bhd|usd|dirhams?|riyals?|rials?|dinars?|rupees?|salary|salaries|wages?|pay|paid|fees?|commission|bonus)\b|वेतन|तनख्वाह|पैसे|रुपये|रुपए|फीस|జీతం|జీతాలు|డబ్బు|రూపాయ|ఫీజు)/iu;

/** The text talks about money, pay or fees (a staff flag only: check before approving). */
export function mentionsMoney(text: string | null | undefined): boolean {
  return Boolean(text && MONEY.test(text));
}

const NEGATIONS = new Set([
  "not",
  "no",
  "never",
  "nothing",
  "none",
  "nobody",
  "without",
  "cannot",
  "can't",
  "cant",
  "don't",
  "dont",
  "didn't",
  "didnt",
  "doesn't",
  "doesnt",
  "won't",
  "wont",
  "isn't",
  "isnt",
  "wasn't",
  "wasnt",
  "aren't",
  "werent",
  "weren't",
  "nahi",
  "नहीं",
  "नही",
  "ना",
  "न",
  "मत",
  "కాదు",
  "లేదు",
  "వద్దు",
  "కాలేదు",
  "లేను",
  "లేరు",
  "రాలేదు",
]);

/** A word for comparison: lower case, apostrophes kept, other punctuation dropped. */
function norm(word: string): string {
  return word
    .toLowerCase()
    .replace(/[’‘`]/gu, "'")
    .replace(/[^\p{L}\p{M}\p{Nd}']/gu, "");
}

function words(text: string): string[] {
  return text.split(/\s+/u).map(norm).filter(Boolean);
}

/** The negations in a text, apostrophes dropped ("dont" → "don't" is a spelling fix, not a new negation). */
function negationsOf(list: string[]): string[] {
  return list
    .filter((w) => NEGATIONS.has(w))
    .map((w) => w.replace(/'/g, ""))
    .sort();
}

/**
 * Character edit distance between two short words: inserting, removing or changing a letter costs 1, and so does
 * swapping two neighbouring letters ("teh" → "the", optimal string alignment).
 */
export function editDistance(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  const d: number[][] = Array.from({ length: x.length + 1 }, (_, i) => Array.from({ length: y.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) best = Math.min(best, d[i - 2]![j - 2]! + 1);
      d[i]![j] = best;
    }
  }
  return d[x.length]![y.length]!;
}

/**
 * A changed word that looks like a slip of the keyboard, not another word: one edit at most (two when both words have
 * 8 letters or more) and the same first letter, unless the first two letters were swapped ("hte" → "the"). Refuses
 * poor → good, sad → glad, cheated → cheered and late → safe. A one-letter change that makes another real word
 * (hate → have) still passes: no rule without a dictionary can tell those apart.
 */
export function isLikelyTypo(a: string, b: string): boolean {
  const x = Array.from(a);
  const y = Array.from(b);
  const sameStart = x[0] === y[0] || (x.length > 1 && y.length > 1 && x[0] === y[1] && x[1] === y[0]);
  return sameStart && editDistance(a, b) <= (Math.min(x.length, y.length) >= 8 ? 2 : 1);
}

/**
 * Short words a spelling fix may add or remove on their own ("went Doha" → "went to Doha"): articles, simple
 * prepositions and "and" in English, Hindi and Telugu. Never a verb or helper ("I was paid" → "I paid" turns the
 * meaning around) and never a describing word ("bad food" → "food").
 */
const FILLER_WORDS = new Set(["a", "an", "the", "to", "of", "in", "on", "at", "for", "and", "का", "की", "के", "में", "पर", "और", "మరియు"]);

type WordOp = { kind: "same" | "sub"; a: string; b: string } | { kind: "del"; a: string } | { kind: "ins"; b: string };

/** Word-level alignment with the fewest changes (substitutions cost 1, as do inserted or removed words). */
function alignWords(a: string[], b: string[]): WordOp[] {
  const n = a.length;
  const m = b.length;
  const cost: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) cost[i]![j] = Math.min(cost[i - 1]![j]! + 1, cost[i]![j - 1]! + 1, cost[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  const ops: WordOp[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && cost[i]![j] === cost[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      ops.push(a[i - 1] === b[j - 1] ? { kind: "same", a: a[i - 1]!, b: b[j - 1]! } : { kind: "sub", a: a[i - 1]!, b: b[j - 1]! });
      i--;
      j--;
    } else if (i > 0 && cost[i]![j] === cost[i - 1]![j]! + 1) {
      ops.push({ kind: "del", a: a[i - 1]! });
      i--;
    } else {
      ops.push({ kind: "ins", b: b[j - 1]! });
      j--;
    }
  }
  return ops.reverse();
}

const NEGATING_PREFIXES = ["un", "in", "im", "ir", "il", "dis", "non"];

/** "happy" → "unhappy": a small change in letters that turns the meaning around. */
function flipsMeaning(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long.endsWith(short) && NEGATING_PREFIXES.includes(long.slice(0, long.length - short.length));
}

/**
 * "alot" → "a lot" or "every one" → "everyone": a word split in two, or two joined, shows as a changed word next to an
 * added or removed word (in either order).
 */
function isSplitOrJoin(first: WordOp, second: WordOp): boolean {
  const same = (x: string, y: string) => x.replace(/'/g, "") === y.replace(/'/g, "");
  const [sub, other, subFirst] = first.kind === "sub" ? [first, second, true] : second.kind === "sub" ? [second, first, false] : [null, null, false];
  if (sub?.kind !== "sub" || !other) return false;
  if (other.kind === "ins") return same(sub.a, subFirst ? sub.b + other.b : other.b + sub.b);
  if (other.kind === "del") return same(subFirst ? sub.a + other.a : other.a + sub.a, sub.b);
  return false;
}

/**
 * One text: only slips of the keyboard, case or punctuation changed. Never a number, an amount or a negation, never
 * a word swapped for another (see isLikelyTypo), and an added or removed word only when it is a filler word.
 */
export function isTypoOnlyText(before: string | null | undefined, after: string | null | undefined): boolean {
  const a = (before ?? "").trim();
  const b = (after ?? "").trim();
  if (a === b) return true;
  if (!a || !b) return false;
  if (changesNumbers(a, b)) return false;
  const wa = words(a);
  const wb = words(b);
  if (!multisetEqual(negationsOf(wa), negationsOf(wb))) return false;
  if (Math.abs(wa.length - wb.length) > 1) return false;
  const ops = alignWords(wa, wb);
  if (ops.filter((o) => o.kind !== "same").length > Math.max(2, Math.ceil(Math.max(wa.length, wb.length) * 0.1))) return false;
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k]!;
    if (op.kind === "same") continue;
    const next = ops[k + 1];
    if (next && isSplitOrJoin(op, next)) {
      k++;
      continue;
    }
    if (op.kind === "sub") {
      if (flipsMeaning(op.a, op.b) || !isLikelyTypo(op.a, op.b)) return false;
    } else if (!FILLER_WORDS.has(op.kind === "ins" ? op.b : op.a)) {
      return false;
    }
  }
  return true;
}

/** Every part of the story is a typo-only edit (see isTypoOnlyText). */
export function isTypoOnlyEdit(before: WorkerStoryText, after: WorkerStoryText): boolean {
  return STORY_PARTS.every((part) => isTypoOnlyText(before[part], after[part]));
}

/** A suggested wording adds or changes a number or amount in any part. */
export function proposalAddsNumbers(before: WorkerStoryText, after: WorkerStoryText): boolean {
  return STORY_PARTS.some((part) => addsNumbers(before[part], after[part]));
}

export function sameText(a: WorkerStoryText, b: WorkerStoryText): boolean {
  return STORY_PARTS.every((part) => (a[part] ?? "") === (b[part] ?? ""));
}

/**
 * The words that differ between two versions of a text, for the staff preview of a fix or a suggestion ("teh" → "the",
 * an added or removed word). Compares the words as typed (case and punctuation included).
 */
export function changedWords(before: string | null | undefined, after: string | null | undefined): { from: string | null; to: string | null }[] {
  const split = (text: string | null | undefined) => (text ?? "").split(/\s+/u).filter(Boolean);
  return alignWords(split(before), split(after))
    .filter((op) => op.kind !== "same")
    .map((op) => (op.kind === "sub" ? { from: op.a, to: op.b } : op.kind === "del" ? { from: op.a, to: null } : { from: null, to: op.b }));
}

/**
 * "See it on the website" for the worker: /stories at the page its card is on, in the worker's language, or the trade
 * or country page that shows it (those pages are English only).
 */
export function storyViewHref(storyId: string, target: StoryViewTarget, locale: Locale): string {
  if (target.kind === "page") return `${target.path}#${storyAnchor(storyId)}`;
  const query = new URLSearchParams();
  if (locale !== DEFAULT_LOCALE) query.set("lang", locale);
  if (target.page > 1) query.set("page", String(target.page));
  const search = query.toString();
  return `${STORIES_PATH}${search ? `?${search}` : ""}#${storyAnchor(storyId)}`;
}

/** Staff: open WhatsApp to ask a departed worker for a story, or to check a suggested wording (GET, audited). */
export function storyAskPath(cvSubmissionId: string, kind: "ask" | "confirm"): string {
  return `${STORIES_ADMIN_PATH}/ask/${cvSubmissionId}?kind=${kind}`;
}
