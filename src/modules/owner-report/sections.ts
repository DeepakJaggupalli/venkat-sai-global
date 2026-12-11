/**
 * What the owner report counts (pure, client-safe; unit-tested in sections.test.ts). Sections in page order, each
 * figure with the permission of the list it summarises and the switch of the feature it counts. The SQL behind each
 * key is in queries.ts; the plain-words catalogue is in README.md. The employer score sheet, document request, worker
 * story and staff task figures come from those features' own counts functions (see queries.ts).
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import { addDays } from "@/modules/training/rules";

import type { CountPair, CurrencyTotal, MetricDef, MoneyRow, ReportMetric, ReportPeriodDays, ReportSection, SectionDef } from "./types";

const fixed = (href: string) => () => href;
const perCurrency = (base: string) => (_period: ReportPeriodDays, currency?: string) => {
  const sep = base.includes("?") ? "&" : "?";
  return currency ? `${base}${sep}currency=${encodeURIComponent(currency)}` : base;
};
/** The list filtered to the period's days (`from` and `to` both inclusive, as the list reads them). */
const inPeriod = (base: string) => (period: ReportPeriodDays) => {
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}from=${period.startDay}&to=${addDays(period.toDay, -1)}`;
};

export const SECTION_DEFS: readonly SectionDef[] = [
  {
    key: "cvs",
    title: "New CVs and where they came from",
    description: "CVs received in the period, by how they reached us.",
    permission: "candidates.view",
    metrics: [
      { key: "cvs.total", label: "New CVs", kind: "count", href: fixed("/admin/cv-submissions") },
      { key: "cvs.website", label: "CVs from the website", kind: "count", href: fixed("/admin/cv-submissions?source=website") },
      { key: "cvs.import", label: "CVs from an Excel import", kind: "count", href: fixed("/admin/cv-submissions?source=import") },
      { key: "cvs.staff", label: "CVs added by staff", kind: "count", href: fixed("/admin/cv-submissions?source=staff") },
      { key: "cvs.poster", label: "CVs sent from a requirement poster", kind: "count", feature: "site.requirements", href: fixed("/admin/cv-submissions") },
    ],
  },
  {
    key: "bookings",
    title: "Bookings and attendance",
    description: "Seats booked for trade tests, training and interview days, and who came on the day.",
    permission: "recruitment.assessments",
    metrics: [
      { key: "bookings.made", label: "Seats booked", kind: "count", feature: "site.bookings", href: fixed("/admin/bookings") },
      { key: "bookings.due", label: "Seats on days in the period", kind: "count", feature: "site.bookings", href: fixed("/admin/bookings") },
      { key: "bookings.attended", label: "Seats attended", kind: "count", feature: "site.bookings", href: fixed("/admin/bookings") },
      { key: "bookings.no_show", label: "Seats that did not come", kind: "count", feature: "site.bookings", href: fixed("/admin/bookings") },
      { key: "queue.served", label: "Seen at the token desk", kind: "count", feature: "ops.walkin_queue", href: fixed("/admin/queue") },
    ],
  },
  {
    key: "tests",
    title: "Trade tests",
    description: "Trade test days and Venkat Sai assessment results recorded in the period.",
    permission: "recruitment.assessments",
    metrics: [
      { key: "tests.days", label: "Trade test sessions held", kind: "count", feature: "site.bookings", href: fixed("/admin/bookings") },
      { key: "tests.completed", label: "Venkat Sai assessments completed", kind: "count", href: inPeriod("/admin/assessments?status=completed") },
      { key: "tests.passed", label: "Trade tests passed", kind: "count", href: inPeriod("/admin/assessments?status=completed") },
      { key: "tests.failed", label: "Trade tests not passed", kind: "count", href: inPeriod("/admin/assessments?status=completed") },
      { key: "tests.retest", label: "Trade tests with a retest advised", kind: "count", href: inPeriod("/admin/assessments?status=completed") },
    ],
  },
  {
    key: "interviews",
    title: "Interviews and selections",
    description: "Employer interview days, Employer Portal interviews and CVs moved to Selected.",
    metrics: [
      { key: "interviews.days", label: "Interview days held", kind: "count", permission: "recruitment.assessments", feature: "ops.interview_days", href: fixed("/admin/bookings") },
      { key: "interviews.attended", label: "Seats attended at interview days", kind: "count", permission: "recruitment.assessments", feature: "ops.interview_days", href: fixed("/admin/bookings") },
      { key: "interviews.selected", label: "Selected at interview days", kind: "count", permission: "recruitment.assessments", feature: "ops.interview_days", href: fixed("/admin/bookings") },
      { key: "interviews.portal", label: "Employer Portal interviews held", kind: "count", permission: "recruitment.view", feature: "portal.employer", href: fixed("/admin/interviews") },
      { key: "cvs.selected", label: "CVs moved to Selected", kind: "count", permission: "candidates.view", href: fixed("/admin/cv-submissions?status=selected") },
    ],
  },
  {
    key: "scores",
    title: "Employer score sheets",
    description: "Interview days the employer's interviewer scored, the people scored, and the decisions staff applied to the results.",
    permission: "recruitment.assessments",
    feature: "ops.interview_days",
    metrics: [
      { key: "scores.days", label: "Interview days scored by the employer", kind: "count", feature: "ops.interview_scores", href: fixed("/admin/bookings") },
      { key: "scores.people", label: "People scored by the employer", kind: "count", feature: "ops.interview_scores", href: fixed("/admin/bookings") },
      { key: "scores.applied", label: "Employer decisions applied to results", kind: "count", feature: "ops.interview_scores", href: fixed("/admin/bookings") },
    ],
  },
  {
    key: "documents",
    title: "Document requests",
    description: "Documents we asked people for with a private link, and what we accepted.",
    permission: "candidates.view",
    feature: "ops.document_requests",
    metrics: [
      { key: "docs.requests", label: "Document requests made", kind: "count", permission: "candidates.manage", href: fixed("/admin/document-requests?show=open") },
      { key: "docs.completed", label: "Document requests completed", kind: "count", permission: "candidates.manage", href: fixed("/admin/document-requests?show=closed") },
      { key: "docs.accepted", label: "Documents accepted", kind: "count", permission: "candidates.manage", href: fixed("/admin/document-requests?show=open") },
      { key: "docs.review_now", label: "Documents waiting for review", kind: "now", permission: "candidates.manage", href: fixed("/admin/document-requests?show=review") },
    ],
  },
  {
    key: "travel",
    title: "Departures and workers abroad",
    description: "The two departure lines come from different records and are never added: one worker can be in both.",
    metrics: [
      { key: "cvs.departed", label: "CVs moved to Departed", kind: "count", permission: "candidates.view", href: fixed("/admin/cv-submissions?status=departed") },
      { key: "portal.departed", label: "People Portal placements departed", kind: "count", permission: "recruitment.mobilisation", href: fixed("/admin/mobilisation") },
      { key: "abroad.now", label: "Workers abroad now (Departed, not marked back)", kind: "now", permission: "candidates.view", href: fixed("/admin/cv-submissions?status=departed") },
      { key: "returns.new", label: "Back and asking for a new job", kind: "count", permission: "candidates.manage", feature: "ops.returning_workers", href: fixed("/admin/returning-workers") },
    ],
  },
  {
    key: "welfare",
    title: "Workers abroad: problems",
    description: "Help requests, salary problems and contract problems that workers reported, and those we closed.",
    permission: "candidates.manage",
    metrics: [
      { key: "help.opened", label: "Help requests opened", kind: "count", feature: "ops.help_requests", href: fixed("/admin/help-requests") },
      { key: "help.closed", label: "Help requests closed", kind: "count", feature: "ops.help_requests", href: fixed("/admin/help-requests?status=resolved") },
      { key: "help.open_now", label: "Help requests still open", kind: "now", feature: "ops.help_requests", href: fixed("/admin/help-requests") },
      { key: "salary.reported", label: "Salary problems reported", kind: "count", feature: "ops.salary_checks", href: fixed("/admin/checkins/salary?show=problems") },
      { key: "salary.resolved", label: "Salary problems closed", kind: "count", feature: "ops.salary_checks", href: fixed("/admin/checkins/salary?show=resolved") },
      { key: "contract.reported", label: "Contract problems reported", kind: "count", feature: "ops.contract_checks", href: fixed("/admin/checkins/contracts") },
      { key: "contract.resolved", label: "Contract problems closed", kind: "count", feature: "ops.contract_checks", href: fixed("/admin/checkins/contracts?show=resolved") },
    ],
  },
  {
    key: "requirements",
    title: "Employer requirements",
    description: "Manpower requests received and filled, counted the same way as the Owner overview.",
    permission: "requirements.view",
    metrics: [
      { key: "req.received", label: "Requirements received", kind: "count", href: fixed("/admin/requirements") },
      { key: "req.filled", label: "Requirements filled", kind: "count", href: fixed("/admin/requirements?status=filled") },
      { key: "req.positions", label: "Positions filled in those requirements", kind: "count", href: fixed("/admin/requirements?status=filled") },
      { key: "req.open_now", label: "Requirements open now", kind: "now", href: fixed("/admin/requirements") },
    ],
  },
  {
    key: "money",
    title: "Invoices and payments",
    description: "One line per currency. Amounts in different currencies are never added together.",
    permission: "commercial.view",
    metrics: [
      { key: "inv.issued", label: "Invoices issued", kind: "money", href: perCurrency("/admin/commercial/invoices") },
      { key: "inv.paid", label: "Invoices paid", kind: "money", href: perCurrency("/admin/commercial/invoices?status=paid") },
      { key: "pay.received", label: "Money received (net of refunds)", kind: "money", href: fixed("/admin/commercial/payments") },
      { key: "inv.overdue_now", label: "Unpaid after the due date now", kind: "money_now", href: perCurrency("/admin/commercial/invoices?status=overdue") },
    ],
  },
  {
    key: "referrals",
    title: "Refer a friend",
    description: "CVs that came through a worker's referral link.",
    permission: "candidates.manage",
    feature: "site.referrals",
    metrics: [
      { key: "ref.counted", label: "Referred friends counted", kind: "count", href: fixed("/admin/referrals") },
      { key: "ref.not_counted", label: "Referrals not counted (own number, already known or over the monthly limit)", kind: "count", href: fixed("/admin/referrals") },
    ],
  },
  {
    key: "stories",
    title: "Worker stories",
    description: "Stories placed workers shared with their consent. A story is public only after staff approve it.",
    permission: "candidates.manage",
    feature: "site.worker_stories",
    metrics: [
      { key: "stories.received", label: "Worker stories received", kind: "count", href: fixed("/admin/reviews/stories?tab=pending") },
      { key: "stories.published", label: "Worker stories published", kind: "count", href: fixed("/admin/reviews/stories?tab=live") },
      { key: "stories.withdrawn", label: "Worker stories withdrawn by the worker", kind: "count", href: fixed("/admin/reviews/stories?tab=closed") },
      { key: "stories.pending_now", label: "Stories waiting for our review", kind: "now", href: fixed("/admin/reviews/stories?tab=pending") },
    ],
  },
  {
    key: "partners",
    title: "Sourcing partners",
    description: "Candidates sent by sourcing partners and reports that a partner asked a candidate for money.",
    permission: "partners.view",
    metrics: [
      { key: "partner.candidates", label: "Candidates sent by partners", kind: "count", feature: "portal.recruiter", href: fixed("/admin/partners/submissions") },
      { key: "partner.money_reports", label: "Reports of a partner asking for money", kind: "count", feature: "ops.partner_trust", href: fixed("/admin/partners/trust") },
      { key: "partner.money_open_now", label: "Money reports still open", kind: "now", feature: "ops.partner_trust", href: fixed("/admin/partners/trust") },
    ],
  },
  {
    key: "whatsapp",
    title: "WhatsApp messages",
    description: "WhatsApp batches made and chats marked sent.",
    permission: "candidates.view",
    feature: "ops.whatsapp_batches",
    metrics: [
      { key: "wa.batches", label: "WhatsApp batches made", kind: "count", permission: "candidates.manage", href: fixed("/admin/whatsapp") },
      { key: "wa.sent", label: "WhatsApp chats opened and marked sent", kind: "count", permission: "candidates.manage", href: fixed("/admin/whatsapp") },
    ],
  },
  {
    key: "tasks",
    title: "Staff tasks and follow-ups",
    description: "Tasks the team created and finished, and open tasks past their due time. Counts only, never titles.",
    permission: "tasks.team",
    feature: "ops.staff_tasks",
    metrics: [
      { key: "tasks.created", label: "Tasks created", kind: "count", href: fixed("/admin/tasks?view=team") },
      { key: "tasks.done", label: "Tasks done", kind: "count", href: fixed("/admin/tasks?view=team") },
      { key: "tasks.overdue_now", label: "Open tasks overdue now", kind: "now", href: fixed("/admin/tasks?view=team") },
    ],
  },
];

/** The permissions a figure needs: its section's and its own, all of them (the list it summarises may need both). */
export function metricPermissions(section: SectionDef, metric: MetricDef): PlatformPermission[] {
  return [section.permission, metric.permission].filter((p): p is PlatformPermission => p !== undefined);
}

/**
 * The sections and figures a viewer may see: each figure needs its permission and its feature (and the section's);
 * sections left without figures are dropped. The report needs dashboard.view on top (checked by the caller).
 */
export function visibleSections(defs: readonly SectionDef[], has: (permission: PlatformPermission) => boolean, on: (feature: FeatureKey) => boolean): SectionDef[] {
  const out: SectionDef[] = [];
  for (const section of defs) {
    if (section.feature && !on(section.feature)) continue;
    const metrics = section.metrics.filter((m) => {
      return metricPermissions(section, m).every(has) && (!m.feature || on(m.feature));
    });
    if (metrics.length) out.push({ ...section, metrics });
  }
  return out;
}

/** "+3", "-2" or "Same". */
export function changeText(current: number, previous: number): string {
  const diff = current - previous;
  if (diff === 0) return "Same";
  return diff > 0 ? `+${diff}` : `-${Math.abs(diff)}`;
}

/** The change as a sentence for screen readers: "3 more than the week before". */
export function changeLabel(current: number, previous: number, prevLabel: string): string {
  const diff = current - previous;
  if (diff === 0) return `Same as ${prevLabel}`;
  return `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than ${prevLabel}`;
}

/** "+AED 3,500.00" / "-INR 1,000.00" / "Same", with the caller's money formatter (page or PDF). */
export function moneyChangeText(current: number, previous: number, currency: string, format: (amountMinor: number, currency: string) => string): string {
  const diff = current - previous;
  if (diff === 0) return "Same";
  return `${diff > 0 ? "+" : "-"}${format(Math.abs(diff), currency)}`;
}

/** The money change as a sentence for screen readers: "AED 3,500.00 more than the week before". */
export function moneyChangeLabel(current: number, previous: number, currency: string, prevLabel: string, format: (amountMinor: number, currency: string) => string): string {
  const diff = current - previous;
  if (diff === 0) return `Same as ${prevLabel}`;
  return `${format(Math.abs(diff), currency)} ${diff > 0 ? "more" : "less"} than ${prevLabel}`;
}

/**
 * One row per currency present in either period (the other filled with zero), sorted by currency. Amounts are never
 * added across currencies; `previous` is null for "now" figures.
 */
export function mergeCurrencyRows(current: readonly CurrencyTotal[], previous: readonly CurrencyTotal[] | null, href: ((currency: string) => string | null) | null): MoneyRow[] {
  const zero = { count: 0, amountMinor: 0 };
  const cur = new Map(current.map((r) => [r.currency, { count: r.count, amountMinor: r.amountMinor }]));
  const prev = new Map((previous ?? []).map((r) => [r.currency, { count: r.count, amountMinor: r.amountMinor }]));
  const currencies = [...new Set([...cur.keys(), ...prev.keys()])].sort();
  return currencies.map((currency) => ({
    currency,
    current: cur.get(currency) ?? zero,
    previous: previous ? (prev.get(currency) ?? zero) : null,
    href: href ? href(currency) : null,
  }));
}

/** Assembles a section from the loaded figures (keys the loader did not return count as zero). */
export function buildSection(
  def: SectionDef,
  period: ReportPeriodDays,
  values: { counts: ReadonlyMap<string, CountPair>; money: ReadonlyMap<string, { current: CurrencyTotal[]; previous: CurrencyTotal[] | null }> },
  linkAllowed: (metric: MetricDef) => boolean,
): ReportSection {
  const metrics: ReportMetric[] = def.metrics.map((m) => {
    const link = linkAllowed(m);
    if (m.kind === "money" || m.kind === "money_now") {
      const money = values.money.get(m.key) ?? { current: [], previous: m.kind === "money" ? [] : null };
      return { key: m.key, label: m.label, kind: m.kind, rows: mergeCurrencyRows(money.current, m.kind === "money" ? (money.previous ?? []) : null, link ? (c) => m.href(period, c) : null) };
    }
    const pair = values.counts.get(m.key) ?? { current: 0, previous: 0 };
    const href = link ? m.href(period) : null;
    return m.kind === "now" ? { key: m.key, label: m.label, kind: "now", current: pair.current, href } : { key: m.key, label: m.label, kind: "count", current: pair.current, previous: pair.previous, href };
  });
  return { key: def.key, title: def.title, description: def.description, metrics };
}
