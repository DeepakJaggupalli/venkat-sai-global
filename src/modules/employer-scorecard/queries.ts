import "server-only";

import { and, asc, eq, ilike, isNull } from "drizzle-orm";

import type { PlatformPermission } from "@/config/permissions";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { env } from "@/lib/env";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { escapeLike } from "@/modules/candidates/profile-rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

import { SCORECARD_LIMITS, SCORECARD_SETTING_KEYS, type ScorecardSort, type ScorecardTab } from "./constants";
import { compareRows, employerSignal, lookbackStart, monthStart, scorecardSources, scorecardThresholds, tabCounts, unionProblemWorkers } from "./rules";
import { emptyRequirements, emptyWatch, invoicesByOrg, recentRequirements, requirementsByOrg, watchByOrg, watchHistory, type InvoiceFacts } from "./sources/business";
import { emptyPlaced, placedByOrg } from "./sources/placements";
import type { SourceResult } from "./sources/sql";
import { contractByOrg, emptyContracts, emptyHelp, emptySalary, helpByOrg, recentContractProblems, recentHelp, salaryByOrg } from "./sources/welfare";
import { checkinsByOrg, emptyCheckins, emptyFeedback, emptyReturns, emptyReviews, feedbackByOrg, recentReturns, recentReviews, returnsByOrg, reviewsByOrg } from "./sources/worker-voice";
import type {
  CheckinSummary,
  ContractSummary,
  EmployerScorecard,
  EmployerSignalSummary,
  HelpSummary,
  PlacedSummary,
  SalarySummary,
  ScorecardFacts,
  ScorecardListRow,
  ScorecardPermissions,
  ScorecardSources,
  ScorecardThresholds,
  WatchSummary,
} from "./types";

/**
 * Employer scorecards (Command Centre: orgs.view or candidates.manage, the same people as the watch list). Every
 * export checks the caller itself. The signal and the counts are the same for every viewer; lists of single records,
 * notes and money follow the permission of their own pages (ScorecardPermissions). Nothing is stored: every number is
 * read live, with one grouped query per source for all the employers asked about, so the list, a scorecard and the
 * employer-page card all build the facts the same way.
 */

const ACCESS: PlatformPermission[] = ["orgs.view", "candidates.manage"];

function assertAccess(ctx: StaffContext): void {
  if (!staffCan(ctx, ACCESS, "any")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

type Context = { now: Date; since: Date; sinceMonth: string; timeZone: string; thisYear: number; thresholds: ScorecardThresholds; sources: ScorecardSources };

/** Settings, switches and the counted window for this request. */
async function loadContext(now: Date): Promise<Context> {
  const [settings, on] = await Promise.all([getSettings(Object.values(SCORECARD_SETTING_KEYS)), enabledFeatures()]);
  const thresholds = scorecardThresholds({
    lookbackMonths: settings[SCORECARD_SETTING_KEYS.lookbackMonths],
    concernWorkers: settings[SCORECARD_SETTING_KEYS.concernWorkers],
    overdueWatchDays: settings[SCORECARD_SETTING_KEYS.overdueWatchDays],
    overdueConcernDays: settings[SCORECARD_SETTING_KEYS.overdueConcernDays],
  });
  const timeZone = env().DEFAULT_TIMEZONE;
  const since = lookbackStart(now, thresholds.lookbackMonths);
  return { now, since, sinceMonth: monthStart(todayInZone(timeZone, since)), timeZone, thisYear: Number(todayInZone(timeZone, now).slice(0, 4)), thresholds, sources: scorecardSources(on) };
}

type SignalData = {
  placed: Map<string, PlacedSummary>;
  watch: Map<string, Omit<WatchSummary, "history">> | null;
  help: SourceResult<Omit<HelpSummary, "recent">> | null;
  contract: SourceResult<Omit<ContractSummary, "recent">> | null;
  checkin: SourceResult<CheckinSummary> | null;
  salary: SourceResult<SalarySummary> | null;
  invoices: Map<string, InvoiceFacts>;
  problemWorkers: Map<string, number>;
};

/** What the signal needs, for many employers at once. A switched-off source is not read (null). */
async function loadSignalData(c: Context, orgIds: string[]): Promise<SignalData> {
  const [placed, watch, help, contract, checkin, salary, invoices] = await Promise.all([
    placedByOrg(orgIds, c.timeZone, c.thisYear),
    c.sources.watch ? watchByOrg(orgIds) : null,
    c.sources.help ? helpByOrg(orgIds, c.since) : null,
    c.sources.contract ? contractByOrg(orgIds, c.since) : null,
    c.sources.checkin ? checkinsByOrg(orgIds, c.since) : null,
    c.sources.salary ? salaryByOrg(orgIds, c.sinceMonth) : null,
    invoicesByOrg(orgIds, c.since, c.now),
  ]);
  const problemWorkers = unionProblemWorkers(help?.problemCvIds, contract?.problemCvIds, checkin?.problemCvIds, salary?.problemCvIds);
  return { placed, watch, help, contract, checkin, salary, invoices, problemWorkers };
}

function factsFor(organizationId: string, data: SignalData): ScorecardFacts {
  const invoices = data.invoices.get(organizationId);
  return {
    placedTotal: data.placed.get(organizationId)?.total ?? 0,
    watchLevel: data.watch?.get(organizationId)?.level ?? null,
    problemWorkers: data.problemWorkers.get(organizationId) ?? 0,
    contractNotFixed: data.contract?.byOrg.get(organizationId)?.notFixedInWindow ?? 0,
    oldestOverdueDays: invoices?.oldestOverdueDays ?? null,
    avgDaysLatePaid: invoices?.avgDaysLatePaid ?? null,
  };
}

const employerColumns = { id: organizations.id, name: organizations.name, employerKind: organizations.employerKind, countryCode: organizations.countryCode, status: organizations.status };

/** An employer organisation (companies and travel agencies) that is not deleted; null otherwise. */
async function employerRow(organizationId: string) {
  const [row] = await db
    .select(employerColumns)
    .from(organizations)
    .where(and(eq(organizations.id, organizationId), eq(organizations.type, "employer"), isNull(organizations.deletedAt)))
    .limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

export type ScorecardListInput = { tab: ScorecardTab; q?: string; sort: { by: ScorecardSort; dir: "asc" | "desc" }; page: PageQuery };

export type ScorecardList = {
  page: Paginated<ScorecardListRow>;
  counts: Record<ScorecardTab, number>;
  thresholds: ScorecardThresholds;
  sources: ScorecardSources;
  since: Date;
  /** More employers matched than the list reads (SCORECARD_LIMITS.employers, by name). */
  truncated: boolean;
};

/** Every employer (by name search), each with its signal; tab, sort and paging happen after the signal is known. */
export async function listEmployerScorecards(ctx: StaffContext, input: ScorecardListInput, now: Date = new Date()): Promise<ScorecardList> {
  assertAccess(ctx);
  const c = await loadContext(now);
  const employers = await db
    .select(employerColumns)
    .from(organizations)
    .where(and(eq(organizations.type, "employer"), isNull(organizations.deletedAt), input.q ? ilike(organizations.name, `%${escapeLike(input.q)}%`) : undefined))
    .orderBy(asc(organizations.name), asc(organizations.id))
    .limit(SCORECARD_LIMITS.employers + 1);
  const truncated = employers.length > SCORECARD_LIMITS.employers;
  const list = employers.slice(0, SCORECARD_LIMITS.employers);
  const data = await loadSignalData(
    c,
    list.map((o) => o.id),
  );
  const rows = list.map((o): ScorecardListRow => {
    const facts = factsFor(o.id, data);
    const result = employerSignal(facts, c.thresholds, c.sources);
    const placed = data.placed.get(o.id) ?? emptyPlaced();
    return {
      ...o,
      signal: result.signal,
      firstReason: result.reasons[0]?.text ?? "",
      placedTotal: placed.total,
      placedThisYear: placed.thisYear,
      lastPlacedAt: placed.lastPlacedAt,
      problemWorkers: facts.problemWorkers,
      watchLevel: facts.watchLevel,
      oldestOverdueDays: facts.oldestOverdueDays,
    };
  });
  const visible = (input.tab === "all" ? rows : rows.filter((r) => r.signal === input.tab)).sort(compareRows(input.sort.by, input.sort.dir));
  return {
    page: paginated(visible.slice(input.page.offset, input.page.offset + input.page.pageSize), visible.length, input.page),
    counts: tabCounts(rows),
    thresholds: c.thresholds,
    sources: c.sources,
    since: c.since,
    truncated,
  };
}

// ---------------------------------------------------------------------------
// One scorecard and the employer-page card
// ---------------------------------------------------------------------------

function permissionsFor(ctx: StaffContext, sources: ScorecardSources): ScorecardPermissions {
  return {
    openCv: staffCan(ctx, "candidates.view"),
    manageWorkers: staffCan(ctx, "candidates.manage"),
    openRequirements: staffCan(ctx, "requirements.view"),
    seeMoney: staffCan(ctx, "commercial.view"),
    openEmployer: staffCan(ctx, "orgs.view"),
    addToWatch: sources.watch && staffCan(ctx, ["orgs.manage", "candidates.manage"], "any"),
    openSettings: staffCan(ctx, "settings.view"),
  };
}

/** The whole scorecard of one employer; null for an unknown, deleted or non-employer organisation. */
export async function getEmployerScorecard(ctx: StaffContext, organizationId: string, now: Date = new Date()): Promise<EmployerScorecard | null> {
  assertAccess(ctx);
  const org = await employerRow(organizationId);
  if (!org) return null;
  const c = await loadContext(now);
  const can = permissionsFor(ctx, c.sources);
  const { sources } = c;
  const id = [org.id];
  const { recent, requirements: recentLimit, reviews: reviewLimit, watchHistory: historyLimit } = SCORECARD_LIMITS;
  const [data, feedback, reviews, returns, requirements, helpList, contractList, reviewList, returnList, requirementList, history] = await Promise.all([
    loadSignalData(c, id),
    sources.feedback ? feedbackByOrg(id) : null,
    sources.reviews ? reviewsByOrg(id) : null,
    sources.returns ? returnsByOrg(id) : null,
    requirementsByOrg(id),
    sources.help && can.manageWorkers ? recentHelp(org.id, recent) : null,
    sources.contract && can.manageWorkers ? recentContractProblems(org.id, recent) : null,
    sources.reviews && can.manageWorkers ? recentReviews(org.id, reviewLimit) : null,
    sources.returns && can.manageWorkers ? recentReturns(org.id, recent) : null,
    can.openRequirements ? recentRequirements(org.id, recentLimit) : null,
    sources.watch ? watchHistory(org.id, historyLimit) : [],
  ]);
  const facts = factsFor(org.id, data);
  return {
    organization: org,
    asOf: now,
    since: c.since,
    timeZone: c.timeZone,
    thresholds: c.thresholds,
    sources,
    facts,
    signal: employerSignal(facts, c.thresholds, sources),
    placed: data.placed.get(org.id) ?? emptyPlaced(),
    feedback: feedback ? (feedback.get(org.id) ?? emptyFeedback()) : null,
    reviews: reviews ? { ...(reviews.get(org.id) ?? emptyReviews()), recent: reviewList } : null,
    checkins: data.checkin ? (data.checkin.byOrg.get(org.id) ?? emptyCheckins()) : null,
    help: data.help ? { ...(data.help.byOrg.get(org.id) ?? emptyHelp()), recent: helpList } : null,
    contracts: data.contract ? { ...(data.contract.byOrg.get(org.id) ?? emptyContracts()), recent: contractList } : null,
    salary: data.salary ? (data.salary.byOrg.get(org.id) ?? emptySalary()) : null,
    returns: returns ? { ...(returns.get(org.id) ?? emptyReturns()), recent: returnList } : null,
    watch: data.watch ? { ...(data.watch.get(org.id) ?? emptyWatch()), history } : null,
    requirements: { ...(requirements.get(org.id) ?? emptyRequirements()), recent: requirementList },
    payments: can.seeMoney ? (data.invoices.get(org.id)?.currencies ?? []) : null,
    can,
  };
}

/** The signal of one employer for the card on its page; null for an unknown, deleted or non-employer organisation. */
export async function getEmployerSignal(ctx: StaffContext, organizationId: string, now: Date = new Date()): Promise<EmployerSignalSummary | null> {
  assertAccess(ctx);
  const org = await employerRow(organizationId);
  if (!org) return null;
  const c = await loadContext(now);
  const data = await loadSignalData(c, [org.id]);
  const placed = data.placed.get(org.id) ?? emptyPlaced();
  return { ...employerSignal(factsFor(org.id, data), c.thresholds, c.sources), placedTotal: placed.total, placedThisYear: placed.thisYear };
}
