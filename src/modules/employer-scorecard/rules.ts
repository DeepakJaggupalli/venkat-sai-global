/**
 * Employer scorecard rules (pure, client-safe; unit-tested in rules.test.ts): the four limits, the counted window,
 * the Good / Watch / Concern / Not enough history signal with every reason that applies, the same rule in words
 * (printed on every scorecard and on the list) and the list helpers. The signal is advice for staff; it never blocks.
 */
import type { FeatureKey } from "@/config/features";
import { SALARY_CHECK_PROBLEM_ANSWERS } from "@/db/schema/salary-checks";
import { CONTRACT_ANSWER_LABELS, CONTRACT_OUTCOME_LABELS } from "@/modules/contract-checks/rules";
import { HELP_KIND_LABELS, HELP_OUTCOME_LABELS } from "@/modules/help-requests/labels";
import { SALARY_ANSWER_LABELS } from "@/modules/salary-checks/rules";

import {
  EMPLOYER_PROBLEM_HELP_KINDS,
  PROBLEM_SOURCES,
  SCORECARD_BOUNDS,
  SCORECARD_DEFAULTS,
  SCORECARD_SIGNALS,
  SCORECARD_SOURCE_LABELS,
  SCORECARD_SOURCES,
  SIGNAL_RANK,
  SIGNAL_SOURCES,
  SOURCE_FEATURES,
  type ScorecardSort,
  type ScorecardTab,
} from "./constants";
import type { PlacedYear, ScorecardFacts, ScorecardListRow, ScorecardSources, ScorecardThresholds, SignalReason, SignalResult, SignalRuleText } from "./types";

const DAY_MS = 86_400_000;

/** Which sources are on: a source needs every switch it depends on. */
export function scorecardSources(on: ReadonlySet<FeatureKey>): ScorecardSources {
  return Object.fromEntries(SCORECARD_SOURCES.map((source) => [source, SOURCE_FEATURES[source].every((key) => on.has(key))])) as ScorecardSources;
}

function clampInt(value: unknown, fallback: number, bounds: { min: number; max: number }): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(n)));
}

/**
 * The settings as usable limits: a missing or invalid value falls back to its default, a value out of range is
 * clamped, and the Concern days are always above the Watch days (Watch days + 1 when they are not).
 */
export function scorecardThresholds(raw: Partial<Record<keyof ScorecardThresholds, unknown>> = {}): ScorecardThresholds {
  const lookbackMonths = clampInt(raw.lookbackMonths, SCORECARD_DEFAULTS.lookbackMonths, SCORECARD_BOUNDS.lookbackMonths);
  const concernWorkers = clampInt(raw.concernWorkers, SCORECARD_DEFAULTS.concernWorkers, SCORECARD_BOUNDS.concernWorkers);
  const overdueWatchDays = clampInt(raw.overdueWatchDays, SCORECARD_DEFAULTS.overdueWatchDays, SCORECARD_BOUNDS.overdueWatchDays);
  const overdueConcernDays = Math.max(clampInt(raw.overdueConcernDays, SCORECARD_DEFAULTS.overdueConcernDays, SCORECARD_BOUNDS.overdueConcernDays), overdueWatchDays + 1);
  return { lookbackMonths, concernWorkers, overdueWatchDays, overdueConcernDays };
}

/** The same moment `months` calendar months earlier; the day is kept, or the month's last day when it has fewer days. */
export function lookbackStart(now: Date, months: number): Date {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1, now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds(), now.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return start;
}

/** First day of the month of a YYYY-MM-DD date (salary checks are counted by month). */
export function monthStart(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

/** Whole days an unpaid invoice is past its due date (0 on the due date, before it, or without one). */
export function daysPastDue(dueAt: Date | null | undefined, at: Date): number {
  if (!dueAt) return 0;
  return Math.max(0, Math.floor((at.getTime() - dueAt.getTime()) / DAY_MS));
}

/** One decimal place, for averages shown to staff. */
export function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const workers = (n: number) => (n === 1 ? "1 worker" : `${n} different workers`);
const days = (n: number) => plural(n, "day", "days");

/** True when at least one source that can show a worker's problem is on. */
function countsProblems(sources: ScorecardSources): boolean {
  return PROBLEM_SOURCES.some((source) => sources[source]);
}

/**
 * The signal and every reason that applies, Concern reasons first, each with its numbers. A switched-off source is
 * ignored. Good needs at least one placement; without one and without a reason the signal is Not enough history.
 */
export function employerSignal(facts: ScorecardFacts, t: ScorecardThresholds, sources: ScorecardSources): SignalResult {
  const window = `in the last ${t.lookbackMonths} months`;
  const problems = countsProblems(sources) ? facts.problemWorkers : 0;
  const overdue = facts.oldestOverdueDays ?? 0;
  const concern: SignalReason[] = [];
  const watch: SignalReason[] = [];

  if (sources.watch && facts.watchLevel === "do_not_send") concern.push({ code: "do_not_send", level: "concern", text: "Marked Do not send on the employer watch list." });
  if (sources.contract && facts.contractNotFixed > 0) {
    concern.push({ code: "contract_not_fixed", level: "concern", text: `${plural(facts.contractNotFixed, "contract check was", "contract checks were")} closed as Not fixed ${window}.` });
  }
  if (problems >= t.concernWorkers) concern.push({ code: "problem_workers", level: "concern", text: `${workers(problems)} had a problem ${window} (Concern from ${t.concernWorkers}).` });
  if (overdue >= t.overdueConcernDays) concern.push({ code: "overdue_invoice", level: "concern", text: `An unpaid invoice is ${days(overdue)} past its due date (Concern from ${t.overdueConcernDays} days).` });

  if (sources.watch && facts.watchLevel === "watch") watch.push({ code: "watch_flag", level: "watch", text: "On the employer watch list as Watch." });
  if (problems > 0 && problems < t.concernWorkers) watch.push({ code: "problem_workers", level: "watch", text: `${workers(problems)} had a problem ${window} (Concern from ${t.concernWorkers}).` });
  if (overdue >= t.overdueWatchDays && overdue < t.overdueConcernDays) {
    watch.push({ code: "overdue_invoice", level: "watch", text: `An unpaid invoice is ${days(overdue)} past its due date (Watch from ${t.overdueWatchDays} days).` });
  }
  if (facts.avgDaysLatePaid !== null && facts.avgDaysLatePaid >= t.overdueWatchDays) {
    watch.push({ code: "late_payments", level: "watch", text: `Invoices paid ${window} were ${plural(facts.avgDaysLatePaid, "day", "days")} late on average (Watch from ${t.overdueWatchDays} days).` });
  }

  if (concern.length) return { signal: "concern", reasons: [...concern, ...watch] };
  if (watch.length) return { signal: "watch", reasons: watch };
  if (facts.placedTotal > 0) {
    // With a source switched off, "nothing in our records" would hide that its records were not read.
    const records = SIGNAL_SOURCES.every((source) => sources[source]) ? "our records" : "the records we read";
    return { signal: "good", reasons: [{ code: "placed", level: "info", text: `${plural(facts.placedTotal, "worker", "workers")} placed with this employer, and nothing in ${records} reached a Watch or Concern limit.` }] };
  }
  return { signal: "no_history", reasons: [{ code: "no_placements", level: "info", text: "We have not placed a worker with this employer yet." }] };
}

/** "a", "a and b", "a, b and c" (or "or"). */
const listOf = (items: readonly string[], last: "and" | "or") => (items.length > 1 ? `${items.slice(0, -1).join(", ")} ${last} ${items[items.length - 1]}` : (items[0] ?? ""));
const quoted = (labels: readonly string[]) => listOf(labels.map((l) => `“${l}”`), "or");
const capitalise = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** The rule in words with the current limits. Switched-off sources are left out of the rule and named in recordsOff. */
export function signalRuleText(t: ScorecardThresholds, sources: ScorecardSources): SignalRuleText {
  const window = `in the last ${t.lookbackMonths} months`;
  const problems = countsProblems(sources);
  const lines = (items: (string | false)[]) => items.filter((item): item is string => Boolean(item));
  const info = lines([sources.feedback && "Employer feedback", sources.reviews && "reviews from workers", sources.returns && "returning workers", "requirements"]);
  const labels = (on: boolean) => SCORECARD_SOURCES.filter((source) => sources[source] === on).map((source) => SCORECARD_SOURCE_LABELS[source]);
  const off = labels(false);
  return {
    concern: lines([
      sources.watch && "The employer is marked Do not send on the employer watch list.",
      sources.contract && `A contract check was closed as Not fixed ${window}.`,
      problems && `${t.concernWorkers} or more different workers had a problem ${window}.`,
      `An unpaid invoice is ${t.overdueConcernDays} or more days past its due date.`,
    ]),
    watch: lines([
      sources.watch && "The employer is on the employer watch list as Watch.",
      problems && `At least 1 worker had a problem ${window}.`,
      `An unpaid invoice is ${t.overdueWatchDays} or more days past its due date.`,
      `Invoices paid ${window} were ${t.overdueWatchDays} or more days late on average.`,
    ]),
    good: "Otherwise Good, when we placed at least one worker there: a Send your CV journey that reached Departed, or a hiring-pipeline placement that joined, completed or needs a replacement.",
    noHistory: "Otherwise Not enough history. We never call an employer Good before we have placed someone there.",
    problemDefinition: problems
      ? lines([
          sources.help && `A help request marked ${quoted(EMPLOYER_PROBLEM_HELP_KINDS.map((k) => HELP_KIND_LABELS[k]))}, unless staff closed it as “${HELP_OUTCOME_LABELS.not_needed}”.`,
          sources.contract && `A contract check answered ${quoted([CONTRACT_ANSWER_LABELS.no, CONTRACT_ANSWER_LABELS.not_sure])}, unless staff closed it as “${CONTRACT_OUTCOME_LABELS.no_difference}”.`,
          sources.checkin && "A safety check-in answered not paid on time or not treated well.",
          sources.salary && `A salary check answered ${quoted(SALARY_CHECK_PROBLEM_ANSWERS.map((a) => SALARY_ANSWER_LABELS[a]))}, unless staff found no real problem.`,
          "Each worker counts once, however many records they have. Only workers whose CV names this employer are counted.",
        ])
      : [],
    infoOnly: `${capitalise(listOf(info, "and"))} are shown for information. They never change the signal.`,
    recordsRead: `Records read: ${listOf([...labels(true), "Requirements", "Invoices"], "and")}.`,
    recordsOff: off.length ? `Not read while switched off in Settings, Modules: ${listOf(off, "and")}.` : null,
  };
}

/** Per employer, the number of different workers (CV ids) across the given sources; a missing source adds nothing. */
export function unionProblemWorkers(...sources: (ReadonlyMap<string, ReadonlySet<string>> | null | undefined)[]): Map<string, number> {
  const union = new Map<string, Set<string>>();
  for (const source of sources) {
    if (!source) continue;
    for (const [organizationId, cvIds] of source) {
      const set = union.get(organizationId) ?? new Set<string>();
      for (const id of cvIds) set.add(id);
      union.set(organizationId, set);
    }
  }
  return new Map([...union].map(([organizationId, set]) => [organizationId, set.size]));
}

/** Workers placed per year (Send your CV and the hiring pipeline side by side), newest year first. */
export function placedYears(cvYears: ReadonlyMap<number, number>, pipelineYears: ReadonlyMap<number, number>): PlacedYear[] {
  const years = [...new Set([...cvYears.keys(), ...pipelineYears.keys()])].sort((a, b) => b - a);
  return years.map((year) => {
    const cv = cvYears.get(year) ?? 0;
    const pipeline = pipelineYears.get(year) ?? 0;
    return { year, cv, pipeline, total: cv + pipeline };
  });
}

const byName = (a: ScorecardListRow, b: ScorecardListRow) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id);

/** List order. Ties always go by name (A to Z); employers never placed with sort last by "last placed" either way. */
export function compareRows(sort: ScorecardSort, dir: "asc" | "desc"): (a: ScorecardListRow, b: ScorecardListRow) => number {
  const sign = dir === "asc" ? 1 : -1;
  if (sort === "name") return (a, b) => sign * byName(a, b);
  if (sort === "lastPlaced") {
    return (a, b) => {
      const x = a.lastPlacedAt?.getTime() ?? null;
      const y = b.lastPlacedAt?.getTime() ?? null;
      if (x === y) return byName(a, b);
      if (x === null) return 1;
      if (y === null) return -1;
      return sign * (x - y);
    };
  }
  const value = (row: ScorecardListRow) => (sort === "signal" ? SIGNAL_RANK[row.signal] : sort === "placed" ? row.placedTotal : row.problemWorkers);
  return (a, b) => sign * (value(a) - value(b)) || byName(a, b);
}

/** Employers per tab (All and each signal). */
export function tabCounts(rows: readonly Pick<ScorecardListRow, "signal">[]): Record<ScorecardTab, number> {
  const counts = { all: rows.length, ...Object.fromEntries(SCORECARD_SIGNALS.map((s) => [s, 0])) } as Record<ScorecardTab, number>;
  for (const row of rows) counts[row.signal] += 1;
  return counts;
}
