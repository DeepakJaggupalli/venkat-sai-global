import "server-only";

import { and, arrayContains, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";

import { SUPER_ADMIN_ROLE_KEY } from "@/config/permissions";
import { db } from "@/db";
import { roles, userRoles, users } from "@/db/schema";
import { SALARY_CHECK_PROBLEM_ANSWERS } from "@/db/schema/salary-checks";
import { ActionError } from "@/lib/actions";
import { maskEmail } from "@/lib/format";
import { weeklyDocumentRequestStats } from "@/modules/document-requests/queries";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { countScoredBetween } from "@/modules/interview-scores/queries";
import { OPEN_TICKET_STATUSES } from "@/modules/operations/constants";
import { OPEN_REQUIREMENT } from "@/modules/operations/owner-overview";
import { staffTaskStats } from "@/modules/operations/queries";
import { MONEY_REPORT_RELATED_TYPE } from "@/modules/partner-trust/queries";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { storyWeekSummary } from "@/modules/worker-stories/queries";

import { OWNER_REPORT_PERMISSION } from "./schemas";
import { buildSection, metricPermissions, SECTION_DEFS, visibleSections } from "./sections";
import type { CountPair, CurrencyTotal, OwnerReport, ReportRange, ReportSection } from "./types";

/**
 * Reads of the owner weekly report. Every figure is an aggregate over our own tables: one scan per source table covers
 * the period and the period before (count(*) filter (where ...) for each), sections run in parallel, and a section or
 * figure the viewer may not see, or whose feature is switched off, never runs its query. No personal data leaves here:
 * only counts and per-currency sums.
 */

type Loaded = { counts: Map<string, CountPair>; money: Map<string, { current: CurrencyTotal[]; previous: CurrencyTotal[] | null }> };
type Loader = (r: ReportRange, want: (key: string) => boolean, now: Date) => Promise<Loaded>;

/** One figure of a two-period scan: count(*) by default, or a sum, or a distinct count, optionally of matching rows only. */
type Spec = { key: string; when?: SQL; sum?: SQL; distinct?: SQL };

const num = (v: unknown): number => (v == null ? 0 : Number(v));
const list = (values: readonly string[]): SQL => sql`(${sql.join(
  values.map((v) => sql`${v}`),
  sql`, `,
)})`;

function bounds(col: SQL, r: ReportRange, date: boolean): { cur: SQL; prev: SQL; any: SQL } {
  const [from, to, prevFrom, prevTo] = date
    ? [sql`${r.startDay}::date`, sql`${r.toDay}::date`, sql`${r.prevStartDay}::date`, sql`${r.prevToDay}::date`]
    : [sql`${r.from}`, sql`${r.to}`, sql`${r.prevFrom}`, sql`${r.prevTo}`];
  return { cur: sql`${col} >= ${from} and ${col} < ${to}`, prev: sql`${col} >= ${prevFrom} and ${col} < ${prevTo}`, any: sql`${col} >= ${prevFrom} and ${col} < ${to}` };
}

function aggregate(spec: Spec, period: SQL): SQL {
  const filter = spec.when ? sql`(${spec.when}) and ${period}` : period;
  if (spec.sum) return sql`coalesce(sum(${spec.sum}) filter (where ${filter}), 0)`;
  if (spec.distinct) return sql`count(distinct ${spec.distinct}) filter (where ${filter})`;
  return sql`count(*) filter (where ${filter})`;
}

/**
 * The figures of `specs` for the period and the period before in one scan of `from`, by the time column `col` (a date
 * column when `date`). Specs the viewer does not get are dropped first; nothing left = no query.
 */
async function twoPeriods(from: SQL, col: SQL, r: ReportRange, want: (key: string) => boolean, specs: Spec[], opts: { where?: SQL; date?: boolean } = {}): Promise<Map<string, CountPair>> {
  const wanted = specs.filter((s) => want(s.key));
  if (!wanted.length) return new Map();
  const b = bounds(col, r, opts.date ?? false);
  const columns = sql.join(
    wanted.flatMap((s, i) => [sql`${aggregate(s, b.cur)} as ${sql.raw(`c${i}`)}`, sql`${aggregate(s, b.prev)} as ${sql.raw(`p${i}`)}`]),
    sql`, `,
  );
  const result = await db.execute<Record<string, unknown>>(sql`select ${columns} from ${from} where ${b.any}${opts.where ? sql` and ${opts.where}` : sql``}`);
  const row = result.rows[0] ?? {};
  return new Map(wanted.map((s, i) => [s.key, { current: num(row[`c${i}`]), previous: num(row[`p${i}`]) }]));
}

/** "Now" figures (current state, no comparison): one scalar sub-query each, in one round trip. */
async function nowCounts(want: (key: string) => boolean, specs: { key: string; query: SQL }[]): Promise<Map<string, CountPair>> {
  const wanted = specs.filter((s) => want(s.key));
  if (!wanted.length) return new Map();
  const columns = sql.join(
    wanted.map((s, i) => sql`(${s.query}) as ${sql.raw(`n${i}`)}`),
    sql`, `,
  );
  const result = await db.execute<Record<string, unknown>>(sql`select ${columns}`);
  const row = result.rows[0] ?? {};
  return new Map(wanted.map((s, i) => [s.key, { current: num(row[`n${i}`]), previous: 0 }]));
}

/** Count and amount per currency for the period and the period before (never added across currencies). */
async function moneyTwoPeriods(table: SQL, col: SQL, amount: SQL, where: SQL, r: ReportRange): Promise<{ current: CurrencyTotal[]; previous: CurrencyTotal[] }> {
  const b = bounds(col, r, false);
  const result = await db.execute<{ currency: string; c: unknown; a: unknown; pc: unknown; pa: unknown }>(sql`
    select currency,
      count(*) filter (where ${b.cur}) as c, coalesce(sum(${amount}) filter (where ${b.cur}), 0) as a,
      count(*) filter (where ${b.prev}) as pc, coalesce(sum(${amount}) filter (where ${b.prev}), 0) as pa
    from ${table} where ${b.any} and ${where}
    group by currency order by currency`);
  const pick = (count: "c" | "pc", amountKey: "a" | "pa") =>
    result.rows.filter((row) => num(row[count]) > 0).map((row) => ({ currency: String(row.currency), count: num(row[count]), amountMinor: num(row[amountKey]) }));
  return { current: pick("c", "a"), previous: pick("pc", "pa") };
}

const merge = (...maps: Map<string, CountPair>[]): Map<string, CountPair> => new Map(maps.flatMap((m) => [...m]));
const counts = async (...parts: Promise<Map<string, CountPair>>[]): Promise<Loaded> => ({ counts: merge(...(await Promise.all(parts))), money: new Map() });

/**
 * Figures from a feature's own counts-only function (`load(from, to)` for a [from, to) range), called once for the
 * period and once for the period before. "Now" figures (`now: true`) are the state at the time of the first call and
 * have no comparison. Nothing wanted = no call.
 */
async function fromFeature<T>(r: ReportRange, want: (key: string) => boolean, load: (from: Date, to: Date) => Promise<T>, figures: { key: string; pick: (stats: T) => number; now?: boolean }[]): Promise<Loaded> {
  const wanted = figures.filter((f) => want(f.key));
  if (!wanted.length) return { counts: new Map(), money: new Map() };
  const [current, previous] = await Promise.all([load(r.from, r.to), wanted.some((f) => !f.now) ? load(r.prevFrom, r.prevTo) : null]);
  return { counts: new Map(wanted.map((f) => [f.key, { current: f.pick(current), previous: f.now || previous === null ? 0 : f.pick(previous) }])), money: new Map() };
}

const NOT_CANCELLED_SLOT = sql`s.status <> 'cancelled'`;
const SLOT_BOOKINGS = sql`slot_bookings b join booking_slots s on s.id = b.slot_id`;
/** A real invoice (not a draft, void invoice or credit note): the Owner overview and the invoice list count the same way. */
const ISSUED_INVOICE = sql`document_type = 'invoice' and status not in ('draft', 'void')`;
/** A report that a sourcing partner asked a candidate for money (as the partner trust page counts them). */
const MONEY_REPORT = sql`t.category = 'fraud_report' and t.related_type = ${MONEY_REPORT_RELATED_TYPE}
  and exists (select 1 from organizations o where o.id = t.related_id and o.type = 'recruitment_partner')`;

const LOADERS: Record<string, Loader> = {
  cvs: (r, want) =>
    counts(
      twoPeriods(sql`cv_submissions`, sql`created_at`, r, want, [
        { key: "cvs.total" },
        { key: "cvs.website", when: sql`source = 'website'` },
        { key: "cvs.import", when: sql`source = 'import'` },
        { key: "cvs.staff", when: sql`source = 'staff'` },
        { key: "cvs.poster", when: sql`requirement_entry_id is not null` },
      ]),
    ),
  bookings: (r, want) =>
    counts(
      twoPeriods(sql`slot_bookings`, sql`created_at`, r, want, [{ key: "bookings.made", sum: sql`seats` }], { where: sql`status <> 'cancelled'` }),
      twoPeriods(
        SLOT_BOOKINGS,
        sql`s.date`,
        r,
        want,
        [
          { key: "bookings.due", when: sql`b.status <> 'cancelled'`, sum: sql`b.seats` },
          { key: "bookings.attended", when: sql`b.status = 'attended'`, sum: sql`b.seats` },
          { key: "bookings.no_show", when: sql`b.status = 'no_show'`, sum: sql`b.seats` },
        ],
        { where: NOT_CANCELLED_SLOT, date: true },
      ),
      twoPeriods(sql`walkin_queue_tokens t join walkin_queue_days d on d.id = t.day_id`, sql`d.date`, r, want, [{ key: "queue.served", when: sql`t.status = 'served'` }], { date: true }),
    ),
  tests: (r, want) =>
    counts(
      twoPeriods(sql`booking_slots s`, sql`s.date`, r, want, [{ key: "tests.days" }], { where: sql`s.kind = 'trade_test' and ${NOT_CANCELLED_SLOT}`, date: true }),
      twoPeriods(
        sql`skill_assessments`,
        sql`completed_at`,
        r,
        want,
        [
          { key: "tests.completed" },
          { key: "tests.passed", when: sql`result = 'pass'` },
          { key: "tests.failed", when: sql`result = 'fail'` },
          { key: "tests.retest", when: sql`result = 'retest'` },
        ],
        { where: sql`status = 'completed'` },
      ),
    ),
  interviews: (r, want) =>
    counts(
      twoPeriods(sql`booking_slots s`, sql`s.date`, r, want, [{ key: "interviews.days" }], { where: sql`s.kind = 'interview' and ${NOT_CANCELLED_SLOT}`, date: true }),
      twoPeriods(SLOT_BOOKINGS, sql`s.date`, r, want, [{ key: "interviews.attended", when: sql`b.status = 'attended'`, sum: sql`b.seats` }], {
        where: sql`s.kind = 'interview' and ${NOT_CANCELLED_SLOT}`,
        date: true,
      }),
      twoPeriods(SLOT_BOOKINGS, sql`b.outcome_at`, r, want, [{ key: "interviews.selected" }], { where: sql`s.kind = 'interview' and b.outcome = 'selected'` }),
      twoPeriods(sql`interviews`, sql`scheduled_start`, r, want, [{ key: "interviews.portal" }], { where: sql`status = 'completed'` }),
      twoPeriods(sql`cv_submission_stage_events`, sql`created_at`, r, want, [{ key: "cvs.selected", distinct: sql`submission_id` }], { where: sql`to_status = 'selected'` }),
    ),
  scores: (r, want) =>
    fromFeature(r, want, countScoredBetween, [
      { key: "scores.days", pick: (s) => s.days },
      { key: "scores.people", pick: (s) => s.people },
      { key: "scores.applied", pick: (s) => s.applied },
    ]),
  documents: (r, want) =>
    fromFeature(r, want, (from, to) => weeklyDocumentRequestStats({ from, to }), [
      { key: "docs.requests", pick: (s) => s.created },
      { key: "docs.completed", pick: (s) => s.completed },
      { key: "docs.accepted", pick: (s) => s.itemsAccepted },
      { key: "docs.review_now", pick: (s) => s.waitingReview, now: true },
    ]),
  travel: (r, want) =>
    counts(
      twoPeriods(sql`cv_submission_stage_events`, sql`created_at`, r, want, [{ key: "cvs.departed", distinct: sql`submission_id` }], { where: sql`to_status = 'departed'` }),
      twoPeriods(sql`mobilisation_records`, sql`departed_at`, r, want, [{ key: "portal.departed" }]),
      twoPeriods(sql`worker_returns`, sql`created_at`, r, want, [{ key: "returns.new" }]),
      nowCounts(want, [
        {
          key: "abroad.now",
          query: sql`select count(*) from cv_submissions c where c.status = 'departed'
            and not exists (select 1 from worker_returns w where w.cv_submission_id = c.id and w.status <> 'abroad')`,
        },
      ]),
    ),
  welfare: (r, want) =>
    counts(
      twoPeriods(sql`help_requests`, sql`created_at`, r, want, [{ key: "help.opened" }]),
      twoPeriods(sql`help_requests`, sql`resolved_at`, r, want, [{ key: "help.closed" }]),
      twoPeriods(sql`worker_salary_checks`, sql`answered_at`, r, want, [{ key: "salary.reported" }], { where: sql`answer in ${list(SALARY_CHECK_PROBLEM_ANSWERS)}` }),
      twoPeriods(sql`worker_salary_checks`, sql`resolved_at`, r, want, [{ key: "salary.resolved" }]),
      twoPeriods(sql`worker_contract_checks`, sql`answered_at`, r, want, [{ key: "contract.reported" }], { where: sql`answer in ('no', 'not_sure')` }),
      twoPeriods(sql`worker_contract_checks`, sql`resolved_at`, r, want, [{ key: "contract.resolved" }]),
      nowCounts(want, [{ key: "help.open_now", query: sql`select count(*) from help_requests where status in ('open', 'in_progress')` }]),
    ),
  requirements: (r, want) =>
    counts(
      twoPeriods(sql`requirement_requests`, sql`coalesce(submitted_at, created_at)`, r, want, [{ key: "req.received" }], { where: sql`status <> 'draft'` }),
      twoPeriods(sql`requirement_requests`, sql`coalesce(closed_at, updated_at)`, r, want, [{ key: "req.filled" }], { where: sql`status = 'filled'` }),
      twoPeriods(sql`requirement_lines l join requirement_requests q on q.id = l.requirement_id`, sql`coalesce(q.closed_at, q.updated_at)`, r, want, [{ key: "req.positions", sum: sql`l.filled_count` }], {
        where: sql`q.status = 'filled'`,
      }),
      nowCounts(want, [{ key: "req.open_now", query: sql`select count(*) from requirement_requests where status in ${OPEN_REQUIREMENT}` }]),
    ),
  money: async (r, want, now) => {
    const [issued, paid, received, overdue] = await Promise.all([
      want("inv.issued") ? moneyTwoPeriods(sql`invoices`, sql`issued_at`, sql`total_minor`, ISSUED_INVOICE, r) : null,
      want("inv.paid") ? moneyTwoPeriods(sql`invoices`, sql`paid_at`, sql`total_minor`, ISSUED_INVOICE, r) : null,
      want("pay.received") ? moneyTwoPeriods(sql`payments`, sql`received_at`, sql`amount_minor - amount_refunded_minor`, sql`status in ('succeeded', 'partially_refunded')`, r) : null,
      want("inv.overdue_now")
        ? db.execute<{ currency: string; c: unknown; a: unknown }>(sql`
            select currency, count(*) as c, coalesce(sum(total_minor - amount_paid_minor), 0) as a
            from invoices
            where document_type = 'invoice' and status in ('issued', 'partially_paid', 'overdue') and due_at < ${now} and total_minor > amount_paid_minor
            group by currency order by currency`)
        : null,
    ]);
    const money: Loaded["money"] = new Map();
    if (issued) money.set("inv.issued", issued);
    if (paid) money.set("inv.paid", paid);
    if (received) money.set("pay.received", received);
    if (overdue) money.set("inv.overdue_now", { current: overdue.rows.map((row) => ({ currency: String(row.currency), count: num(row.c), amountMinor: num(row.a) })), previous: null });
    return { counts: new Map(), money };
  },
  referrals: (r, want) =>
    counts(
      twoPeriods(sql`referral_attributions`, sql`created_at`, r, want, [
        { key: "ref.counted", when: sql`outcome = 'counted'` },
        { key: "ref.not_counted", when: sql`outcome <> 'counted'` },
      ]),
    ),
  stories: (r, want) =>
    fromFeature(r, want, storyWeekSummary, [
      { key: "stories.received", pick: (s) => s.received },
      { key: "stories.published", pick: (s) => s.published },
      { key: "stories.withdrawn", pick: (s) => s.withdrawn },
      { key: "stories.pending_now", pick: (s) => s.waitingForStaff, now: true },
    ]),
  partners: (r, want) =>
    counts(
      twoPeriods(sql`partner_submissions`, sql`created_at`, r, want, [{ key: "partner.candidates" }], { where: sql`status <> 'withdrawn'` }),
      twoPeriods(sql`support_tickets t`, sql`t.created_at`, r, want, [{ key: "partner.money_reports" }], { where: MONEY_REPORT }),
      nowCounts(want, [{ key: "partner.money_open_now", query: sql`select count(*) from support_tickets t where ${MONEY_REPORT} and t.status in ${list(OPEN_TICKET_STATUSES)}` }]),
    ),
  whatsapp: (r, want) =>
    counts(
      twoPeriods(sql`whatsapp_batches`, sql`created_at`, r, want, [{ key: "wa.batches" }]),
      twoPeriods(sql`whatsapp_batch_recipients`, sql`done_at`, r, want, [{ key: "wa.sent" }], { where: sql`status = 'sent'` }),
    ),
  tasks: (r, want, now) =>
    fromFeature(r, want, (from, to) => staffTaskStats({ from, to }, now), [
      { key: "tasks.created", pick: (s) => s.created },
      { key: "tasks.done", pick: (s) => s.completed },
      { key: "tasks.overdue_now", pick: (s) => s.openOverdue, now: true },
    ]),
};

/**
 * The report for one period as `ctx` may see it (dashboard.view; each section and figure also needs the permission of
 * the list it summarises, and its feature switched on). Figure links are set only when the viewer may open the list.
 */
export async function getOwnerReport(ctx: StaffContext, range: ReportRange, now: Date = new Date()): Promise<OwnerReport> {
  if (!staffCan(ctx, OWNER_REPORT_PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const on = await enabledFeatures();
  const defs = visibleSections(
    SECTION_DEFS,
    (p) => staffCan(ctx, p),
    (f) => on.has(f),
  );
  const sections: ReportSection[] = await Promise.all(
    defs.map(async (def) => {
      const keys = new Set(def.metrics.map((m) => m.key));
      const values = await LOADERS[def.key]!(range, (key) => keys.has(key), now);
      return buildSection(def, range, values, (m) => staffCan(ctx, metricPermissions(def, m)));
    }),
  );
  return { range, sections, generatedAt: now };
}

export type RecipientOption = { id: string; name: string; emailMasked: string | null };

/** Active staff who may see the report (dashboard.view, or a super admin): the people the Monday email can go to. */
export async function listRecipientOptions(): Promise<RecipientOption[]> {
  const rows = await db
    .selectDistinct({ id: users.id, name: users.displayName, email: users.email })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(roles, and(eq(roles.id, userRoles.roleId), eq(roles.scope, "platform")))
    .where(and(eq(users.isStaff, true), eq(users.status, "active"), or(eq(roles.key, SUPER_ADMIN_ROLE_KEY), arrayContains(roles.permissions, [OWNER_REPORT_PERMISSION]))))
    .orderBy(asc(users.displayName), asc(users.id));
  return rows.map((r) => ({ id: r.id, name: r.name, emailMasked: r.email ? maskEmail(r.email) : null }));
}

/** Display names of staff accounts (for chosen recipients who can no longer get the email). */
export async function staffNames(ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: users.id, name: users.displayName })
    .from(users)
    .where(inArray(users.id, [...ids]));
  return new Map(rows.map((r) => [r.id, r.name]));
}
