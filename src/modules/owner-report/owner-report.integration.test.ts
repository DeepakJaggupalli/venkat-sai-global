/**
 * Integration tests for the owner weekly report against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_owner_report
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_owner_report npx vitest run --project integration src/modules/owner-report
 *   node scripts/test-db.mjs vsg_test_owner_report --drop
 *
 * Rows are seeded in the week of Monday 30 November 2026 and the week before (India time), with fixed timestamps.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Owner weekly report (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { eq, inArray, like } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createCandidate, createUser, staffContext } = await import("@/modules/organizations/testing");
  const { MONEY_REPORT_RELATED_TYPE } = await import("@/modules/partner-trust/queries");
  const { reportRange } = await import("./periods");
  const { getOwnerReport } = await import("./queries");
  const { runOwnerReportEmail } = await import("./service");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type OwnerReport = import("./types").OwnerReport;
  type MoneyRow = import("./types").MoneyRow;
  type MoneyTotal = import("./types").MoneyTotal;
  type CvStatus = import("@/db/schema/cv-submissions").CvSubmissionStatus;

  const SETTING_KEYS = ["owner_report.email_enabled", "owner_report.email_user_ids"];
  const FLAG_KEYS = ["reports.owner_weekly", "ops.salary_checks", "ops.staff_tasks"];
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];

  /** An India-time wall clock instant. */
  const at = (day: string, time = "12:00") => new Date(`${day}T${time}:00.000+05:30`);
  const tag = () => randomUUID().slice(0, 8).toUpperCase();
  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const LONG_AGO = at("2026-06-01");
  /** "Now" for the report: Wednesday 9 December 2026, so the default week is 30 Nov to 6 Dec. */
  const NOW = at("2026-12-09", "10:00");
  const WEEK = reportRange("week", "2026-11-30", NOW);
  const NEXT_WEEK = reportRange("week", "2026-12-07", NOW);
  /** Wednesday 2 December 15:00: the week of 30 November "so far". */
  const WEDNESDAY = at("2026-12-02", "15:00");
  const WEEK_SO_FAR = reportRange("week", "2026-11-30", WEDNESDAY);

  let admin: StaffContext;
  let departedCount = 0;
  /**
   * The same reports before this file seeds anything. Other suites share the database in a full integration run (and
   * some write inside these weeks), so every figure below is measured against them.
   */
  let base: OwnerReport;
  let baseNext: OwnerReport;
  let baseSoFar: OwnerReport;

  async function cv(values: { source?: "website" | "import" | "staff"; createdAt?: Date; status?: CvStatus } = {}) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-R${tag()}`,
        name: "Report test worker",
        phone: phone(),
        tradeLabel: "Pipe welder",
        consentToContact: true,
        source: values.source ?? "website",
        status: values.status ?? "received",
        createdAt: values.createdAt ?? LONG_AGO,
      })
      .returning({ id: s.cvSubmissions.id });
    if (values.status === "departed") departedCount += 1;
    return row!.id;
  }

  async function slot(kind: "trade_test" | "interview", date: string, status: "open" | "cancelled" = "open") {
    const [row] = await db
      .insert(s.bookingSlots)
      .values({ code: `VSG-SLT-R${tag()}`, kind, title: "Report test date", trade: "Pipe welder", venue: "Workshop", capacity: 20, date, startTime: "10:00", status, cancelledAt: status === "cancelled" ? LONG_AGO : null })
      .returning({ id: s.bookingSlots.id });
    return row!.id;
  }

  async function booking(slotId: string, values: Partial<typeof s.slotBookings.$inferInsert>) {
    await db.insert(s.slotBookings).values({ code: `VSG-BKG-R${tag()}`, slotId, name: "Booked person", phone: phone(), trade: "Pipe welder", consentToContact: true, ...values });
  }

  const metric = (report: OwnerReport, key: string) => report.sections.flatMap((section) => section.metrics).find((m) => m.key === key);

  /** A count or "now" figure as this file seeded it: the figure minus the same figure in `before`. */
  const count = (report: OwnerReport, key: string, before: OwnerReport = base) => {
    const m = metric(report, key);
    const b = metric(before, key);
    if (m?.kind === "count") return { current: m.current - (b?.kind === "count" ? b.current : 0), previous: m.previous - (b?.kind === "count" ? b.previous : 0) };
    if (m?.kind === "now") return { current: m.current - (b?.kind === "now" ? b.current : 0) };
    return m;
  };

  /** Money rows as this file seeded them: per currency, minus the rows in `before`; currencies it did not touch are left out. */
  const money = (report: OwnerReport, key: string, before: OwnerReport = base): MoneyRow[] => {
    const rows = (r: OwnerReport) => {
      const m = metric(r, key);
      return m?.kind === "money" || m?.kind === "money_now" ? m.rows : [];
    };
    const old = new Map(rows(before).map((row) => [row.currency, row]));
    const minus = (a: MoneyTotal, b: MoneyTotal | null | undefined): MoneyTotal => ({ count: a.count - (b?.count ?? 0), amountMinor: a.amountMinor - (b?.amountMinor ?? 0) });
    return rows(report)
      .map((row) => ({ ...row, current: minus(row.current, old.get(row.currency)?.current), previous: row.previous ? minus(row.previous, old.get(row.currency)?.previous) : null }))
      .filter((row) => row.current.count || row.current.amountMinor || row.previous?.count || row.previous?.amountMinor);
  };

  beforeAll(async () => {
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    savedFlags = await db.select().from(s.featureFlags).where(inArray(s.featureFlags.key, FLAG_KEYS));
    await setFeatureFlag("reports.owner_weekly", true, null);
    await setFeatureFlag("ops.salary_checks", true, null);
    await setFeatureFlag("ops.staff_tasks", true, null);
    await db
      .insert(s.currencies)
      .values([
        { code: "INR", name: "Indian rupee", symbol: "₹" },
        { code: "AED", name: "UAE dirham", symbol: "AED" },
      ])
      .onConflictDoNothing();
    admin = staffContext(await createUser({ isStaff: true, displayName: "Report admin" }));
    [base, baseNext, baseSoFar] = await Promise.all([getOwnerReport(admin, WEEK, NOW), getOwnerReport(admin, NEXT_WEEK, NOW), getOwnerReport(admin, WEEK_SO_FAR, WEDNESDAY)]);

    // CVs: four on Wednesday, one on Sunday 23:30 (this week), one on Monday 00:10 (next week); two the week before.
    for (const source of ["website", "website", "import", "staff"] as const) await cv({ source, createdAt: at("2026-12-02") });
    await cv({ source: "website", createdAt: at("2026-12-06", "23:30") });
    await cv({ source: "staff", createdAt: at("2026-12-07", "00:10") });
    await cv({ source: "website", createdAt: at("2026-11-25", "10:00") });
    await cv({ source: "website", createdAt: at("2026-11-27") });

    // Stage events: one CV moved to Selected twice (counted once), another once; one the week before; one departure.
    const selectedA = await cv();
    const selectedB = await cv();
    const departed = await cv({ status: "departed" });
    await db.insert(s.cvSubmissionStageEvents).values([
      { submissionId: selectedA, toStatus: "selected", createdAt: at("2026-12-01") },
      { submissionId: selectedA, fromStatus: "selected", toStatus: "contacted", createdAt: at("2026-12-02") },
      { submissionId: selectedA, fromStatus: "contacted", toStatus: "selected", createdAt: at("2026-12-03") },
      { submissionId: selectedB, toStatus: "selected", createdAt: at("2026-12-04") },
      { submissionId: selectedB, toStatus: "selected", createdAt: at("2026-11-24") },
      { submissionId: departed, fromStatus: "visa", toStatus: "departed", createdAt: at("2026-12-05") },
    ]);

    // Bookings: a trade test day and an interview day this week, a trade test day the week before, a cancelled day.
    const test = await slot("trade_test", "2026-12-03");
    const interview = await slot("interview", "2026-12-04");
    await slot("trade_test", "2026-11-25");
    const cancelled = await slot("trade_test", "2026-12-02", "cancelled");
    await booking(test, { seats: 2, status: "attended", createdAt: at("2026-12-01") });
    await booking(test, { seats: 1, status: "no_show", createdAt: at("2026-12-01") });
    await booking(test, { seats: 1, status: "cancelled", createdAt: at("2026-12-01") });
    await booking(interview, { seats: 1, status: "attended", outcome: "selected", outcomeAt: at("2026-12-04", "15:00"), createdAt: at("2026-11-26") });
    await booking(cancelled, { seats: 3, createdAt: at("2026-11-20") });

    // Venkat Sai assessments: two passed and one not passed this week, a retest advised the week before.
    const { candidateId } = await createCandidate(await createUser({ displayName: "Assessed worker" }));
    const assessment = (result: "pass" | "fail" | "retest", completedAt: Date) => ({
      code: `VSG-SKA-R${tag()}`,
      candidateId,
      trade: "Pipe welder",
      scheduledAt: completedAt,
      status: "completed" as const,
      result,
      completedAt,
    });
    await db
      .insert(s.skillAssessments)
      .values([assessment("pass", at("2026-12-02")), assessment("pass", at("2026-12-03")), assessment("fail", at("2026-12-03")), assessment("retest", at("2026-11-24"))]);

    // Workers abroad: help requests, a salary problem and contract problems.
    // One open help request per CV at a time (help_requests_open_cv_uq).
    const help = (values: Partial<typeof s.helpRequests.$inferInsert>) => ({
      code: `VSG-HELP-R${tag()}`,
      source: "checkin_link" as const,
      kind: "salary" as const,
      contactPhone: phone(),
      ...values,
    });
    await db
      .insert(s.helpRequests)
      .values([
        help({ cvSubmissionId: departed, createdAt: at("2026-12-01") }),
        help({ cvSubmissionId: await cv(), createdAt: at("2026-12-02"), status: "resolved", resolvedAt: at("2026-12-03"), outcome: "helped", resolutionNote: "Sorted" }),
        help({ cvSubmissionId: await cv(), createdAt: at("2026-11-23") }),
      ]);
    const abroad = await cv({ status: "departed" });
    await db.insert(s.workerSalaryChecks).values([
      { cvSubmissionId: departed, salaryMonth: "2026-11-01", status: "resolved", answer: "late", source: "staff", answeredAt: at("2026-12-02"), outcome: "paid", resolvedAt: at("2026-12-04") },
      { cvSubmissionId: abroad, salaryMonth: "2026-11-01", status: "ok", answer: "on_time", source: "staff", answeredAt: at("2026-12-02") },
    ]);
    await db.insert(s.workerContractChecks).values([
      { cvSubmissionId: departed, source: "staff", answer: "no", status: "open", answeredAt: at("2026-12-03") },
      { cvSubmissionId: abroad, source: "staff", answer: "not_sure", status: "open", answeredAt: at("2026-11-26") },
      { cvSubmissionId: await cv({ status: "departed" }), source: "staff", answer: "yes", status: "ok", answeredAt: at("2026-12-03") },
    ]);

    // Requirements: one received this week, one filled this week (5 positions), a draft (never counted).
    const requirement = (values: Partial<typeof s.requirementRequests.$inferInsert>) => ({
      code: `VSG-REQ-R${tag()}`,
      source: "staff_entry" as const,
      title: "Welders for Doha",
      contactName: "HR manager",
      totalPositions: 5,
      ...values,
    });
    await db.insert(s.requirementRequests).values([
      requirement({ status: "submitted", submittedAt: at("2026-12-02") }),
      requirement({ status: "draft", createdAt: at("2026-12-02") }),
    ]);
    const [filled] = await db
      .insert(s.requirementRequests)
      .values(requirement({ status: "filled", submittedAt: at("2026-10-01"), closedAt: at("2026-12-05") }))
      .returning({ id: s.requirementRequests.id });
    await db.insert(s.requirementLines).values([
      { requirementId: filled!.id, roleTitle: "Pipe welder", positions: 3, filledCount: 3 },
      { requirementId: filled!.id, roleTitle: "Fitter", positions: 2, filledCount: 2 },
    ]);

    // Money in two currencies: never added together.
    const party = { buyerSnapshot: { legalName: "Report buyer" }, sellerSnapshot: { legalName: "Venkat Sai Global" } };
    await db.insert(s.invoices).values([
      { code: `INV-R-${tag()}`, currency: "AED", status: "paid", subtotalMinor: 1_000_000, totalMinor: 1_000_000, amountPaidMinor: 1_000_000, issuedAt: at("2026-12-01"), dueAt: at("2026-12-15"), paidAt: at("2026-12-04"), ...party },
      { code: `INV-R-${tag()}`, currency: "AED", status: "issued", subtotalMinor: 250_000, totalMinor: 250_000, issuedAt: at("2026-12-02"), dueAt: at("2026-12-20"), ...party },
      { code: `INV-R-${tag()}`, currency: "INR", status: "issued", subtotalMinor: 4_500_000, totalMinor: 4_500_000, issuedAt: at("2026-11-24"), dueAt: at("2026-12-01"), ...party },
      { currency: "INR", status: "draft", subtotalMinor: 9_000, totalMinor: 9_000, dueAt: at("2026-12-01") },
    ]);
    await db.insert(s.payments).values([
      { code: `VSG-PAY-R${tag()}`, currency: "AED", provider: "manual", status: "succeeded", amountMinor: 1_000_000, receivedAt: at("2026-12-04") },
      { code: `VSG-PAY-R${tag()}`, currency: "INR", provider: "manual", status: "partially_refunded", amountMinor: 50_000, amountRefundedMinor: 20_000, receivedAt: at("2026-11-25") },
    ]);

    // Refer a friend: one counted and one own number this week, one counted the week before.
    const [referrer] = await db.insert(s.referrers).values({ code: `R${tag()}`, name: "Referrer", phone: phone() }).returning({ id: s.referrers.id });
    await db.insert(s.referralAttributions).values([
      { cvSubmissionId: await cv(), referrerId: referrer!.id, phoneHash: randomUUID(), outcome: "counted", createdAt: at("2026-12-02") },
      { cvSubmissionId: await cv(), referrerId: referrer!.id, phoneHash: randomUUID(), outcome: "self_referral", createdAt: at("2026-12-03") },
      { cvSubmissionId: await cv(), referrerId: referrer!.id, phoneHash: randomUUID(), outcome: "counted", createdAt: at("2026-11-26") },
    ]);

    // A report that a sourcing partner asked for money, still open.
    const [partner] = await db
      .insert(s.organizations)
      .values({ type: "recruitment_partner", name: "Report partner", slug: `report-partner-${tag().toLowerCase()}` })
      .returning({ id: s.organizations.id });
    await db.insert(s.supportTickets).values({
      code: `VSG-TKT-R${tag()}`,
      category: "fraud_report",
      subject: "Asked for money",
      relatedType: MONEY_REPORT_RELATED_TYPE,
      relatedId: partner!.id,
      createdAt: at("2026-12-03"),
    });

    // WhatsApp: a batch this week with two chats marked sent and one still to send.
    const [batch] = await db
      .insert(s.whatsappBatches)
      .values({ title: "Job alert", templateTitle: "Job alert", purpose: "job_alert", language: "en", body: "Hello", sourceKind: "cv_filter", sourceLabel: "Test", createdAt: at("2026-12-02") })
      .returning({ id: s.whatsappBatches.id });
    await db.insert(s.whatsappBatchRecipients).values([
      { batchId: batch!.id, cvSubmissionId: await cv(), position: 1, phoneHash: randomUUID(), status: "sent", doneAt: at("2026-12-02", "13:00") },
      { batchId: batch!.id, cvSubmissionId: await cv(), position: 2, phoneHash: randomUUID(), status: "sent", doneAt: at("2026-12-03") },
      { batchId: batch!.id, cvSubmissionId: await cv(), position: 3, phoneHash: randomUUID() },
    ]);

    // Staff tasks: one made and finished this week; one made the week before and still open past its due time.
    await db.insert(s.tasks).values([
      { title: "Report test task", status: "done", createdAt: at("2026-12-01"), completedAt: at("2026-12-03") },
      { title: "Report test task", createdAt: at("2026-11-25"), dueAt: at("2026-12-08") },
    ]);
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await db.delete(s.featureFlags).where(inArray(s.featureFlags.key, FLAG_KEYS));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await pool.end();
  });

  it("counts each figure for the week and the week before (Sunday 23:30 in the week, Monday 00:10 in the next)", async () => {
    const r = await getOwnerReport(admin, WEEK, NOW);
    expect(count(r, "cvs.total")).toEqual({ current: 5, previous: 2 });
    expect(count(r, "cvs.website")).toEqual({ current: 3, previous: 2 });
    expect(count(r, "cvs.import")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "cvs.staff")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "cvs.selected")).toEqual({ current: 2, previous: 1 });
    expect(count(r, "cvs.departed")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "abroad.now")).toEqual({ current: departedCount });

    expect(count(r, "bookings.made")).toEqual({ current: 3, previous: 1 });
    expect(count(r, "bookings.due")).toEqual({ current: 4, previous: 0 });
    expect(count(r, "bookings.attended")).toEqual({ current: 3, previous: 0 });
    expect(count(r, "bookings.no_show")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "tests.days")).toEqual({ current: 1, previous: 1 });
    expect(count(r, "tests.completed")).toEqual({ current: 3, previous: 1 });
    expect(count(r, "tests.passed")).toEqual({ current: 2, previous: 0 });
    expect(count(r, "tests.failed")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "tests.retest")).toEqual({ current: 0, previous: 1 });
    expect(count(r, "interviews.days")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "interviews.attended")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "interviews.selected")).toEqual({ current: 1, previous: 0 });

    expect(count(r, "help.opened")).toEqual({ current: 2, previous: 1 });
    expect(count(r, "help.closed")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "help.open_now")).toEqual({ current: 2 });
    expect(count(r, "salary.reported")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "salary.resolved")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "contract.reported")).toEqual({ current: 1, previous: 1 });

    expect(count(r, "req.received")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "req.filled")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "req.positions")).toEqual({ current: 5, previous: 0 });
    expect(count(r, "req.open_now")).toEqual({ current: 1 });

    expect(count(r, "ref.counted")).toEqual({ current: 1, previous: 1 });
    expect(count(r, "ref.not_counted")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "partner.money_reports")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "partner.money_open_now")).toEqual({ current: 1 });
    expect(count(r, "wa.batches")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "wa.sent")).toEqual({ current: 2, previous: 0 });

    // Figures from another feature's own counts function, called for both weeks.
    expect(count(r, "tasks.created")).toEqual({ current: 1, previous: 1 });
    expect(count(r, "tasks.done")).toEqual({ current: 1, previous: 0 });
    expect(count(r, "tasks.overdue_now")).toEqual({ current: 1 });

    const next = await getOwnerReport(admin, NEXT_WEEK, NOW);
    // The week of 7 December is the current one (so far): the Monday 00:10 CV counts there, and the week before is cut
    // to the same elapsed time (Monday to Wednesday 10:00), before the Wednesday 12:00 CVs.
    expect(next.range.partial).toBe(true);
    expect(count(next, "cvs.staff", baseNext)).toEqual({ current: 1, previous: 0 });
    expect(count(next, "cvs.total", baseNext)).toEqual({ current: 1, previous: 0 });
  });

  it("keeps money per currency with no total across currencies", async () => {
    const r = await getOwnerReport(admin, WEEK, NOW);
    expect(metric(r, "inv.issued")?.kind).toBe("money");
    expect(money(r, "inv.issued")).toEqual([
      { currency: "AED", current: { count: 2, amountMinor: 1_250_000 }, previous: { count: 0, amountMinor: 0 }, href: "/admin/commercial/invoices?currency=AED" },
      { currency: "INR", current: { count: 0, amountMinor: 0 }, previous: { count: 1, amountMinor: 4_500_000 }, href: "/admin/commercial/invoices?currency=INR" },
    ]);
    expect(money(r, "pay.received").map((x) => [x.currency, x.current.amountMinor, x.previous?.amountMinor])).toEqual([
      ["AED", 1_000_000, 0],
      ["INR", 0, 30_000],
    ]);
    expect(metric(r, "inv.overdue_now")?.kind).toBe("money_now");
    expect(money(r, "inv.overdue_now")).toEqual([{ currency: "INR", current: { count: 1, amountMinor: 4_500_000 }, previous: null, href: "/admin/commercial/invoices?status=overdue&currency=INR" }]);
  });

  it("shows only the sections the viewer may open", async () => {
    const noMoney = await getOwnerReport(staffContext(admin.user, ["dashboard.view", "candidates.view", "candidates.manage", "requirements.view"]), WEEK, NOW);
    expect(noMoney.sections.map((x) => x.key)).not.toContain("money");
    const cvOnly = await getOwnerReport(staffContext(admin.user, ["dashboard.view", "candidates.view"]), WEEK, NOW);
    expect(cvOnly.sections.map((x) => x.key)).toEqual(["cvs", "interviews", "travel"]);
    expect(cvOnly.sections.find((x) => x.key === "travel")!.metrics.map((m) => m.key)).toEqual(["cvs.departed", "abroad.now"]);
    await expect(getOwnerReport(staffContext(admin.user, ["candidates.view"]), WEEK, NOW)).rejects.toThrow();
  });

  it("leaves out the figures of a switched-off feature", async () => {
    await setFeatureFlag("ops.salary_checks", false, null);
    try {
      const r = await getOwnerReport(admin, WEEK, NOW);
      const welfare = r.sections.find((x) => x.key === "welfare")!;
      expect(welfare.metrics.some((m) => m.key.startsWith("salary."))).toBe(false);
      expect(welfare.metrics.some((m) => m.key === "help.opened")).toBe(true);
    } finally {
      await setFeatureFlag("ops.salary_checks", true, null);
    }
  });

  it("compares the current week so far with the same elapsed time of the week before", async () => {
    expect(WEEK_SO_FAR.partial).toBe(true);
    const r = await getOwnerReport(admin, WEEK_SO_FAR, WEDNESDAY);
    // This week: the four Wednesday CVs (Sunday's is still ahead); the week before: only the Wednesday 10:00 one.
    expect(count(r, "cvs.total", baseSoFar)).toEqual({ current: 4, previous: 1 });
  });

  describe("Monday email", () => {
    let withAccess = "";
    let without = "";
    const monday = at("2026-12-07", "05:45");

    beforeAll(async () => {
      const role = async (permissions: string[]) => {
        const [row] = await db.insert(s.roles).values({ scope: "platform", key: `report-${tag().toLowerCase()}`, name: "Report role", permissions }).returning({ id: s.roles.id });
        return row!.id;
      };
      const a = await createUser({ isStaff: true, displayName: "Owner" });
      const b = await createUser({ isStaff: true, displayName: "Clerk" });
      await db.insert(s.userRoles).values([
        { userId: a.id, roleId: await role(["dashboard.view", "candidates.view"]) },
        { userId: b.id, roleId: await role(["candidates.view"]) },
      ]);
      withAccess = a.id;
      without = b.id;
    });

    const jobs = () => db.select().from(s.backgroundJobs).where(like(s.backgroundJobs.dedupeKey, "notify:owner-report:%"));

    it("does nothing on other days or while it is off", async () => {
      await setSetting("owner_report.email_enabled", false, null);
      await setSetting("owner_report.email_user_ids", [withAccess], null);
      expect(await runOwnerReportEmail(monday)).toEqual({ status: "off", recipients: 0, skipped: 0 });
      await setSetting("owner_report.email_enabled", true, null);
      expect(await runOwnerReportEmail(at("2026-12-08", "05:45"))).toEqual({ status: "not_monday", recipients: 0, skipped: 0 });
      expect(await jobs()).toHaveLength(0);
    });

    it("sends once per person who can see the report, with counts only, and never twice", async () => {
      await setSetting("owner_report.email_enabled", true, null);
      await setSetting("owner_report.email_user_ids", [withAccess, without], null);
      expect(await runOwnerReportEmail(monday)).toEqual({ status: "sent", recipients: 1, skipped: 1 });
      const sent = await jobs();
      expect(sent).toHaveLength(1);
      expect(sent[0]!.type).toBe("notifications.dispatch");
      expect(sent[0]!.dedupeKey).toBe(`notify:owner-report:2026-11-30:${withAccess}`);
      const payload = sent[0]!.payload as { recipients: { userId: string }[]; data: { period: string; lines: string }; link: string };
      expect(payload.recipients).toEqual([{ userId: withAccess }]);
      expect(payload.link).toBe("/admin/reports/weekly?period=week&start=2026-11-30");
      expect(payload.data.period).toBe("30 Nov to 6 Dec 2026");
      const before = metric(base, "cvs.total");
      const [current, previous] = before?.kind === "count" ? [before.current + 5, before.previous + 2] : [5, 2];
      expect(payload.data.lines).toContain(`New CVs: ${current} (week before: ${previous})`);
      expect(payload.data.lines).not.toMatch(/AED|INR|Invoices|Help requests/);

      expect(await runOwnerReportEmail(monday)).toEqual({ status: "sent", recipients: 1, skipped: 1 });
      expect(await jobs()).toHaveLength(1);
      await db.delete(s.backgroundJobs).where(eq(s.backgroundJobs.dedupeKey, `notify:owner-report:2026-11-30:${withAccess}`));
    });
  });
});
