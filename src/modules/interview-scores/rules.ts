/**
 * Pure score-sheet rules (no I/O; client-safe; unit-tested in rules.test.ts): criteria, score checks and averages,
 * the link's state and end, who goes on a sheet and with which number, the under-18 rule, whether a decision still
 * needs applying, the summaries for the cards and the requirement page, and the Employer Portal pages' way back.
 */
import type { BookingSlotStatus, SlotBookingOutcome, SlotBookingStatus } from "@/db/schema/bookings";
import type { InterviewScoreCriterion, InterviewScoreSheetStatus } from "@/db/schema/interview-scores";
import { sameName, venueDateTimeToUtc, venueNow } from "@/modules/bookings/rules";
import { contactDetailIn } from "@/modules/employer-shortlists/rules";

import {
  CRITERIA_LIBRARY,
  CRITERION_KEYS,
  CUSTOM_KEYS,
  KEEP_MONTHS,
  LIBRARY_KEYS,
  LINK_DAYS_AFTER,
  LINK_MAX_DAYS,
  MAX_CRITERIA,
  MAX_CUSTOM,
  MAX_NUMBER,
  SCORE_LIMITS,
  type ApplyState,
  type SheetState,
} from "./constants";

const DAY_MS = 24 * 3600 * 1000;

export type Scores = Record<string, number>;
export type FieldErrors = Record<string, string[]>;

/** The form field (and error key) of one criterion's 1 to 5 radio group. */
export const scoreField = (key: string) => `score_${key}`;

// ---------------------------------------------------------------------------------------------------------------------
// Criteria
// ---------------------------------------------------------------------------------------------------------------------

/** A new sheet without an earlier sheet of the same requirement: the five library criteria. */
export function defaultCriteria(): InterviewScoreCriterion[] {
  return CRITERIA_LIBRARY.map((c) => ({ ...c }));
}

/**
 * Library criteria (in the order given) plus up to three typed labels as custom_1 .. custom_3. Empty labels are
 * skipped; unknown library keys and duplicates are dropped. The editor builds its list with it; the service checks
 * the result again with criteriaProblems.
 */
export function buildCriteria(libraryKeys: readonly string[], customLabels: readonly string[]): InterviewScoreCriterion[] {
  const out: InterviewScoreCriterion[] = [];
  for (const key of libraryKeys) {
    const known = CRITERIA_LIBRARY.find((c) => c.key === key);
    if (known && !out.some((c) => c.key === key)) out.push({ ...known });
  }
  customLabels
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .slice(0, MAX_CUSTOM)
    .forEach((label, i) => out.push({ key: CUSTOM_KEYS[i]!, label }));
  return out;
}

/** The next free custom key on a list, or null when all three are used. */
export function nextCustomKey(criteria: readonly InterviewScoreCriterion[]): string | null {
  return CUSTOM_KEYS.find((k) => !criteria.some((c) => c.key === k)) ?? null;
}

/**
 * Why a list of criteria cannot be saved (empty when it can): 1 to 8, unique known keys, library labels unchanged,
 * custom labels 1 to 60 characters without contact details (the employer reads them).
 */
export function criteriaProblems(criteria: readonly InterviewScoreCriterion[]): string[] {
  const problems: string[] = [];
  if (!criteria.length) problems.push("Choose at least one thing to score.");
  if (criteria.length > MAX_CRITERIA) problems.push(`Choose up to ${MAX_CRITERIA} things to score.`);
  const keys = criteria.map((c) => c.key);
  if (new Set(keys).size !== keys.length) problems.push("Each criterion can be on the sheet once.");
  if (keys.some((k) => !CRITERION_KEYS.includes(k))) problems.push("Choose criteria from the list or type your own.");
  for (const c of criteria) {
    const library = CRITERIA_LIBRARY.find((l) => l.key === c.key);
    if (library && library.label !== c.label) problems.push(`Keep the name of "${library.label}".`);
    if (!library) {
      const label = c.label.trim();
      if (!label || label.length > SCORE_LIMITS.criterionLabel) problems.push(`Name each of your own criteria in 1 to ${SCORE_LIMITS.criterionLabel} characters.`);
      else if (contactDetailIn(label)) problems.push(`Remove the phone number or email from "${label}": the employer reads it.`);
    }
  }
  return [...new Set(problems)];
}

/** Criteria are frozen once anyone on the sheet has a score or a decision, so results stay comparable. */
export function criteriaLocked(rows: readonly { scores: Scores; decision: SlotBookingOutcome | null }[]): boolean {
  return rows.some((r) => r.decision !== null || Object.keys(r.scores).length > 0);
}

// ---------------------------------------------------------------------------------------------------------------------
// Scores
// ---------------------------------------------------------------------------------------------------------------------

const isScore = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

/**
 * Scores for a sheet's criteria: only its keys, whole numbers 1 to 5. With a decision every criterion needs a score;
 * without one, a partly filled sheet is kept as a draft. Errors are keyed by the radio group (`score_<key>`).
 */
export function validateScores(
  criteria: readonly InterviewScoreCriterion[],
  scores: Readonly<Record<string, unknown>>,
  decision: SlotBookingOutcome | null,
): { ok: true; scores: Scores } | { ok: false; fieldErrors: FieldErrors } {
  const fieldErrors: FieldErrors = {};
  const clean: Scores = {};
  for (const [key, value] of Object.entries(scores)) {
    const criterion = criteria.find((c) => c.key === key);
    if (!criterion) fieldErrors._form = ["The criteria of this sheet changed. Reload the page and score again."];
    else if (!isScore(value)) fieldErrors[scoreField(key)] = [`Choose a score from 1 to 5 for ${criterion.label}`];
    else clean[key] = value;
  }
  if (decision) {
    for (const c of criteria) if (!(c.key in clean) && !fieldErrors[scoreField(c.key)]) fieldErrors[scoreField(c.key)] = [`Score ${c.label} before you choose a decision`];
  }
  return Object.keys(fieldErrors).length ? { ok: false, fieldErrors } : { ok: true, scores: clean };
}

/** Average of the sheet's criteria that have a score, to one decimal; null when none has. */
export function averageScore(criteria: readonly InterviewScoreCriterion[], scores: Scores): number | null {
  const values = criteria.map((c) => scores[c.key]).filter(isScore);
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

/** "4.3" or "-". */
export function averageText(value: number | null): string {
  return value === null ? "-" : value.toFixed(1);
}

// ---------------------------------------------------------------------------------------------------------------------
// The link
// ---------------------------------------------------------------------------------------------------------------------

export type SheetLinkFacts = { status: InterviewScoreSheetStatus; expiresAt: Date | null; slotStatus: BookingSlotStatus };

/** cancelled (the day) → draft → stopped → expired (at the exact second) → live. */
export function sheetLinkState(facts: SheetLinkFacts, now: Date = new Date()): SheetState {
  if (facts.slotStatus === "cancelled") return "cancelled";
  if (facts.status === "draft") return "draft";
  if (facts.status === "stopped") return "stopped";
  if (!facts.expiresAt || facts.expiresAt.getTime() <= now.getTime()) return "expired";
  return "live";
}

/** The second the link is issued (whole seconds, so the token for it is the same every time it is copied). */
export function issueInstant(now: Date = new Date()): Date {
  return new Date(Math.floor(now.getTime() / 1000) * 1000);
}

/** The token's own end: LINK_MAX_DAYS after it was issued. */
export function linkCapAt(linkIssuedAt: Date): Date {
  return new Date(linkIssuedAt.getTime() + LINK_MAX_DAYS * DAY_MS);
}

/** "2026-12-05" plus `days` calendar days. */
export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The setting interview_scores.link_days_after as a whole number of days (0 to 14, else 3). */
export function clampDaysAfter(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= LINK_DAYS_AFTER.min && n <= LINK_DAYS_AFTER.max ? n : LINK_DAYS_AFTER.default;
}

/** The setting interview_scores.keep_months (3 to 120, else 24). */
export function clampKeepMonths(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= KEEP_MONTHS.min && n <= KEEP_MONTHS.max ? n : KEEP_MONTHS.default;
}

/** The end of the interview date plus `daysAfter` days, venue time (midnight at the venue that ends that day). */
export function linkExpiry(slotDate: string, daysAfter: number): Date {
  return venueDateTimeToUtc(addDays(slotDate, clampDaysAfter(daysAfter) + 1), "00:00");
}

/** A new link from `issuedAt` works until linkExpiry, never past its own cap. */
export function shareExpiry(issuedAt: Date, slotDate: string, daysAfter: number): Date {
  return new Date(Math.min(linkExpiry(slotDate, daysAfter).getTime(), linkCapAt(issuedAt).getTime()));
}

/** Scoring opens on the interview date (venue time), so nobody fills in decisions before the day. */
export function canScoreToday(slotDate: string, now: Date = new Date()): boolean {
  return venueNow(now).date >= slotDate;
}

/** Score rows of days before this date (venue time) are deleted: `months` calendar months before today. */
export function retentionCutoff(months: number, now: Date = new Date()): string {
  const today = venueNow(now).date;
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) - clampKeepMonths(months);
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// People on a sheet
// ---------------------------------------------------------------------------------------------------------------------

export type SheetBooking = { id: string; status: SlotBookingStatus; organizationName: string | null; seats: number };

/** Individual, not cancelled bookings get a row; a travel agency or company booking (several seats) never does. */
export function eligibleForSheet(booking: Pick<SheetBooking, "status" | "organizationName" | "seats">): boolean {
  return booking.status !== "cancelled" && !booking.organizationName && booking.seats === 1;
}

/**
 * New rows for the eligible bookings without one, in booking order, numbered after the highest number ever given on
 * the sheet (numbers are never reused). Stops at MAX_NUMBER.
 */
export function newRows(bookings: readonly SheetBooking[], existingBookingIds: ReadonlySet<string>, lastNumber: number): { bookingId: string; number: number }[] {
  const out: { bookingId: string; number: number }[] = [];
  let next = lastNumber;
  for (const b of bookings) {
    if (!eligibleForSheet(b) || existingBookingIds.has(b.id)) continue;
    if (next >= MAX_NUMBER) break;
    next += 1;
    out.push({ bookingId: b.id, number: next });
  }
  return out;
}

export type ProfileFacts = { legalName: string | null; displayName: string; isMinor: boolean };

/**
 * The same under-18 rule as the interview-day pack (bookings/pack.ts packSource): the profile under the booking's
 * name decides; without one, either the booker's or the number's profile being a minor's hides the person (the
 * booking may be for them).
 */
export function isMinorBooking(name: string, own: ProfileFacts | null, phone: ProfileFacts | null): boolean {
  const named = (p: ProfileFacts | null) => (p && (sameName(name, p.displayName) || sameName(name, p.legalName ?? "")) ? p : null);
  const profile = named(own) ?? named(phone);
  return profile ? profile.isMinor : Boolean(own?.isMinor || phone?.isMinor);
}

/**
 * none: no decision · done: the booking's result already is the decision, or staff applied this decision (a later
 * manual change by staff stands) · changed: the employer changed the decision after staff applied it · apply: not
 * applied yet.
 */
export function applyState(row: { decision: SlotBookingOutcome | null; appliedDecision: SlotBookingOutcome | null }, bookingOutcome: SlotBookingOutcome | null): ApplyState {
  if (!row.decision) return "none";
  if (bookingOutcome === row.decision) return "done";
  if (row.appliedDecision === null) return "apply";
  return row.appliedDecision === row.decision ? "done" : "changed";
}

// ---------------------------------------------------------------------------------------------------------------------
// Summaries
// ---------------------------------------------------------------------------------------------------------------------

export type SheetSummary = { total: number; scored: number; notScored: number; selected: number; hold: number; notSelected: number };

export function summariseSheet(rows: readonly { scoredAt: Date | null; decision: SlotBookingOutcome | null }[]): SheetSummary {
  const out: SheetSummary = { total: rows.length, scored: 0, notScored: 0, selected: 0, hold: 0, notSelected: 0 };
  for (const r of rows) {
    if (r.scoredAt) out.scored++;
    else out.notScored++;
    if (r.decision === "selected") out.selected++;
    else if (r.decision === "waitlisted") out.hold++;
    else if (r.decision === "not_selected") out.notSelected++;
  }
  return out;
}

/** "Scored 3 of 5 · Selected 1 · Hold 1 · Not selected 1". */
export function summaryText(s: SheetSummary): string {
  return `Scored ${s.scored} of ${s.total} · Selected ${s.selected} · Hold ${s.hold} · Not selected ${s.notSelected}`;
}

export type CriterionResult = { key: string; label: string; average: number | null; count: number };

/** Library criteria compare by key; custom ones by their label (custom_1 may mean something else on another day). */
function resultKey(c: InterviewScoreCriterion): string {
  return (LIBRARY_KEYS as readonly string[]).includes(c.key) ? c.key : `custom:${c.label.trim().toLocaleLowerCase("en")}`;
}

/**
 * Per-criterion averages across a requirement's interview days. Days may score different criteria: each criterion is
 * averaged over the people scored on it, under the label of the newest day that used it (days are given newest
 * first). Library criteria come first in library order, then the custom ones.
 */
export function requirementResults(days: readonly { criteria: readonly InterviewScoreCriterion[]; rows: readonly { scores: Scores; decision: SlotBookingOutcome | null; scoredAt: Date | null }[] }[]): {
  criteria: CriterionResult[];
  summary: SheetSummary;
} {
  const totals = new Map<string, { label: string; sum: number; count: number }>();
  for (const day of days) {
    for (const c of day.criteria) if (!totals.has(resultKey(c))) totals.set(resultKey(c), { label: c.label, sum: 0, count: 0 });
    for (const row of day.rows) {
      for (const c of day.criteria) {
        const v = row.scores[c.key];
        if (!isScore(v)) continue;
        const t = totals.get(resultKey(c))!;
        t.sum += v;
        t.count += 1;
      }
    }
  }
  const order = (key: string) => {
    const i = (LIBRARY_KEYS as readonly string[]).indexOf(key);
    return i === -1 ? LIBRARY_KEYS.length : i;
  };
  const criteria = [...totals.entries()]
    .map(([key, t]) => ({ key, label: t.label, average: t.count ? Math.round((t.sum / t.count) * 10) / 10 : null, count: t.count }))
    .sort((a, b) => order(a.key) - order(b.key));
  return { criteria, summary: summariseSheet(days.flatMap((d) => d.rows)) };
}

/** After a save: the form's next expected save time and, for "Save and next", the next person (or the list). */
export function scoreSaveResult(saved: { scoredAt: Date; nextNumber: number | null }, next: boolean): { scoredAt: string; goTo: number | "list" | null } {
  return { scoredAt: saved.scoredAt.toISOString(), goTo: next ? (saved.nextNumber ?? "list") : null };
}

/** "Candidate 3". */
export function candidateLabel(number: number): string {
  return `Candidate ${number}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Employer Portal
// ---------------------------------------------------------------------------------------------------------------------

export type PortalTrail = { crumbs: { label: string; href: string }[]; back: { label: string; href: string } };

/**
 * The way back from an Employer Portal score sheet. Members who manage requirements go back to the requirement, under
 * the list's own name (Manpower requirements for a travel agency). Members who only run interviews (Hiring Manager,
 * Recruiter) cannot open those pages, so their way back is Interviews.
 */
export function portalSheetTrail(requirement: { id: string; title: string }, viewer: { managesRequirements: boolean; travelAgency: boolean }): PortalTrail {
  if (!viewer.managesRequirements) return { crumbs: [{ label: "Interviews", href: "/employer/interviews" }], back: { label: "Back to interviews", href: "/employer/interviews" } };
  const href = `/employer/requirements/${requirement.id}`;
  return {
    crumbs: [
      { label: viewer.travelAgency ? "Manpower requirements" : "Workforce requirements", href: "/employer/requirements" },
      { label: requirement.title, href },
    ],
    back: { label: "Back to the requirement", href },
  };
}
