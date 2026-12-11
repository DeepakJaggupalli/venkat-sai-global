/**
 * Employer scorecard types (client-safe). Everything is worked out on request from our own records; nothing here is
 * stored. Lists of individual records are null when the viewer lacks the permission of their own pages.
 */
import type { EmployerKind, OrgStatus } from "@/db/schema/_constants";
import type { ContractCheckAnswer, ContractCheckOutcome, ContractCheckStatus } from "@/db/schema/contract-checks";
import type { EmployerWatchLevel, EmployerWatchReason, EmployerWatchSource } from "@/db/schema/employer-watch";
import type { HelpRequestKind, HelpRequestOutcome, HelpRequestStatus } from "@/db/schema/help-requests";
import type { RequirementStatus } from "@/db/schema/operations";
import type { SalaryCheckProblemAnswer } from "@/db/schema/salary-checks";
import type { WorkerReturnOutcome, WorkerReturnStatus } from "@/db/schema/worker-returns";
import type { WorkerReviewStatus } from "@/db/schema/worker-reviews";

import type { ScorecardSignal, ScorecardSource } from "./constants";

export type { ScorecardSignal, ScorecardSource };

/** The four limits of the rule (Settings, Recruitment), already clamped by scorecardThresholds. */
export type ScorecardThresholds = { lookbackMonths: number; concernWorkers: number; overdueWatchDays: number; overdueConcernDays: number };

/** Which sources are switched on for this request. */
export type ScorecardSources = Record<ScorecardSource, boolean>;

/** What the signal is worked out from (the same for every viewer). */
export type ScorecardFacts = {
  /** Departed CVs plus joined, completed or replacement-required pipeline placements (all time). */
  placedTotal: number;
  /** Effective active watch-list level (null when not flagged or the watch list is off). */
  watchLevel: EmployerWatchLevel | null;
  /** Different workers (CVs) with a problem in the counted months, each counted once across sources. */
  problemWorkers: number;
  /** Contract checks closed as Not fixed in the counted months. */
  contractNotFixed: number;
  /** Days past its due date of the oldest unpaid invoice, any currency (null = none past due). */
  oldestOverdueDays: number | null;
  /** Average days late of invoices paid in the counted months, any currency (null = none paid with a due date). */
  avgDaysLatePaid: number | null;
};

export type SignalReasonCode =
  | "do_not_send"
  | "contract_not_fixed"
  | "problem_workers"
  | "overdue_invoice"
  | "watch_flag"
  | "late_payments"
  | "placed"
  | "no_placements";

export type SignalReason = { code: SignalReasonCode; level: "concern" | "watch" | "info"; text: string };
export type SignalResult = { signal: ScorecardSignal; reasons: SignalReason[] };

/**
 * The rule in words, built from the same thresholds as employerSignal so text and logic cannot drift. recordsRead names
 * every source read; recordsOff names the switched-off ones (null when all are on), so Good is never read as "no records".
 */
export type SignalRuleText = {
  concern: string[];
  watch: string[];
  good: string;
  noHistory: string;
  problemDefinition: string[];
  infoOnly: string;
  recordsRead: string;
  recordsOff: string | null;
};

export type ScorecardListRow = {
  id: string;
  name: string;
  employerKind: EmployerKind | null;
  countryCode: string | null;
  status: OrgStatus;
  signal: ScorecardSignal;
  firstReason: string;
  placedTotal: number;
  placedThisYear: number;
  lastPlacedAt: Date | null;
  problemWorkers: number;
  watchLevel: EmployerWatchLevel | null;
  oldestOverdueDays: number | null;
};

// ---------------------------------------------------------------------------
// Sections of one scorecard
// ---------------------------------------------------------------------------

export type PlacedYear = { year: number; cv: number; pipeline: number; total: number };

export type PlacedSummary = {
  byYear: PlacedYear[];
  total: number;
  thisYear: number;
  /** Send your CV journeys at Selected, Medical, Visa or Ticket. */
  cvInProgress: number;
  /** Pipeline placements pending joining or mobilising. */
  pipelineInProgress: number;
  replacementsNeeded: number;
  lastPlacedAt: Date | null;
};

export type FeedbackSummary = { answered: number; avgWorkQuality: number | null; avgConduct: number | null; wouldRehireYes: number; wouldRehireNo: number; waiting: number };

export type RecentReview = { id: string; rating: number; displayName: string; body: string; status: WorkerReviewStatus; createdAt: Date };
export type ReviewSummary = { count: number; avgRating: number | null; lowRatings: number; recent: RecentReview[] | null };

export type CheckinSummary = { answered: number; notPaidOnTime: number; notTreatedWell: number; problemWorkersInWindow: number };

export type HelpKindRow = { kind: HelpRequestKind; inWindow: number; allTime: number; open: number; countsAsProblem: boolean };
export type RecentHelp = { id: string; code: string; kind: HelpRequestKind; status: HelpRequestStatus; outcome: HelpRequestOutcome | null; createdAt: Date; cv: { id: string; code: string } | null };
export type HelpSummary = { kinds: HelpKindRow[]; total: number; open: number; problemWorkersInWindow: number; recent: RecentHelp[] | null };

export type RecentContractProblem = { id: string; cv: { id: string; code: string }; answer: ContractCheckAnswer; status: ContractCheckStatus; outcome: ContractCheckOutcome | null; answeredAt: Date };
export type ContractSummary = {
  answers: Record<ContractCheckAnswer, number>;
  open: number;
  outcomes: Partial<Record<ContractCheckOutcome, number>>;
  notFixedInWindow: number;
  problemWorkersInWindow: number;
  recent: RecentContractProblem[] | null;
};

export type SalarySummary = {
  problemReports: number;
  problemReportsInWindow: number;
  workers: number;
  workersInWindow: number;
  open: number;
  byAnswer: Record<SalaryCheckProblemAnswer, number>;
};

export type RecentReturn = {
  id: string;
  cv: { id: string; code: string };
  status: WorkerReturnStatus;
  returnedOn: string | null;
  contractEndsOn: string | null;
  outcome: WorkerReturnOutcome | null;
  workerNote: string | null;
  staffNote: string | null;
  updatedAt: Date;
};
export type ReturnsSummary = {
  total: number;
  abroad: number;
  available: number;
  closed: number;
  outcomes: Partial<Record<WorkerReturnOutcome, number>>;
  backBeforeContractEnd: number;
  redeployed: number;
  recent: RecentReturn[] | null;
};

/** One watch flag without its details or clear reason (those stay on the employer page). */
export type WatchHistoryRow = {
  id: string;
  level: EmployerWatchLevel;
  reason: EmployerWatchReason;
  source: EmployerWatchSource;
  createdAt: Date;
  flaggedByName: string | null;
  clearedAt: Date | null;
  clearedByName: string | null;
};
export type WatchSummary = { level: EmployerWatchLevel | null; history: WatchHistoryRow[] };

export type RecentRequirement = {
  id: string;
  code: string;
  title: string;
  status: RequirementStatus;
  totalPositions: number;
  submittedAt: Date | null;
  closedAt: Date | null;
  /** Hiring-pipeline placements (joined, completed, replacement needed) on the requirement's jobs. */
  placements: number;
};
export type RequirementsSummary = { byStatus: Partial<Record<RequirementStatus, number>>; total: number; positions: number; recent: RecentRequirement[] | null };

/** One currency's invoices; amounts are never added across currencies. */
export type CurrencyPayments = {
  currency: string;
  issued: number;
  open: number;
  outstandingMinor: number;
  oldestDaysPastDue: number | null;
  paidInWindow: number;
  paidLate: number;
  avgDaysLate: number | null;
};

export type ScorecardPermissions = {
  /** CV codes link to the CV page (candidates.view). */
  openCv: boolean;
  /** Help request links, contract-check answers per worker, returning-worker notes and review texts (candidates.manage). */
  manageWorkers: boolean;
  /** Requirement codes and titles (requirements.view). */
  openRequirements: boolean;
  /** Payment amounts per currency (commercial.view). */
  seeMoney: boolean;
  /** The employer page and its watch card (orgs.view). */
  openEmployer: boolean;
  /** "Add to the watch list" (orgs.manage or candidates.manage, watch list on). */
  addToWatch: boolean;
  /** The settings link (settings.view). */
  openSettings: boolean;
};

export type EmployerScorecard = {
  organization: { id: string; name: string; employerKind: EmployerKind | null; countryCode: string | null; status: OrgStatus };
  asOf: Date;
  /** Start of the counted months. */
  since: Date;
  timeZone: string;
  thresholds: ScorecardThresholds;
  sources: ScorecardSources;
  facts: ScorecardFacts;
  signal: SignalResult;
  placed: PlacedSummary;
  feedback: FeedbackSummary | null;
  reviews: ReviewSummary | null;
  checkins: CheckinSummary | null;
  help: HelpSummary | null;
  contracts: ContractSummary | null;
  salary: SalarySummary | null;
  returns: ReturnsSummary | null;
  watch: WatchSummary | null;
  requirements: RequirementsSummary;
  /** Null without commercial.view (the overdue days still show in the signal reasons). */
  payments: CurrencyPayments[] | null;
  can: ScorecardPermissions;
};

/** The employer page card. */
export type EmployerSignalSummary = SignalResult & { placedTotal: number; placedThisYear: number };
