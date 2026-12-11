/**
 * Integration tests for employer scorecards against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_scorecard
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_scorecard npx vitest run --project integration src/modules/employer-scorecard
 *   node scripts/test-db.mjs vsg_test_scorecard --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database. Every switch and setting changed here is restored.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("employer scorecards (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { FEATURES } = await import("@/config/features");
  const { env } = await import("@/lib/env");
  const { getFeatureFlagRow, getSetting, setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createCandidate, createUser, seedReferenceData, staffContext } = await import("@/modules/organizations/testing");
  const { todayInZone } = await import("@/modules/training/rules");
  const { SOURCE_FEATURES } = await import("./constants");
  const { getEmployerScorecard, getEmployerSignal, listEmployerScorecards } = await import("./queries");
  type FeatureKey = import("@/config/features").FeatureKey;
  type CvSubmissionStatus = import("@/db/schema/cv-submissions").CvSubmissionStatus;

  const tag = randomUUID().replace(/-/g, "").slice(0, 8);
  const DAY = 86_400_000;
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const isoDate = (d: Date) => d.toISOString().slice(0, 10);
  const timeZone = env().DEFAULT_TIMEZONE;
  const yearOf = (d: Date) => Number(todayInZone(timeZone, d).slice(0, 4));
  const thisYear = yearOf(now);
  const lastYear = thisYear - 1;
  const code = () => randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();

  await seedReferenceData();

  // Every source on for the main checks; the previous state comes back in afterAll.
  const SWITCHES = [...new Set(Object.values(SOURCE_FEATURES).flat())] as FeatureKey[];
  const previousSwitches = await Promise.all(SWITCHES.map(async (key) => [key, (await getFeatureFlagRow(key))?.enabled ?? FEATURES[key].default] as const));
  const previousConcernWorkers = await getSetting("employer_scorecard.concern_workers");
  for (const key of SWITCHES) await setFeatureFlag(key, true, null);

  afterAll(async () => {
    for (const [key, on] of previousSwitches) await setFeatureFlag(key, on, null);
    await setSetting("employer_scorecard.concern_workers", previousConcernWorkers, null);
    await pool.end();
  });

  const adminUser = await createUser({ isStaff: true, displayName: "Scorecard admin" });
  const admin = staffContext(adminUser);
  const orgsOnly = staffContext(await createUser({ isStaff: true, displayName: "Employer desk" }), ["orgs.view"]);
  const outsider = staffContext(await createUser({ isStaff: true, displayName: "Jobs desk" }), ["jobs.view"]);

  // ---------------------------------------------------------------- fixtures
  async function makeOrg(name: string, type: "employer" | "recruitment_partner" = "employer") {
    const [org] = await db
      .insert(s.organizations)
      .values({ type, name: `${name} ${tag}`, slug: `scorecard-${randomUUID().slice(0, 12)}`, status: "verified", countryCode: "IN" })
      .returning();
    return org!;
  }

  async function makeCv(placedOrganizationId: string, status: CvSubmissionStatus, statusChangedAt: Date) {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-S${code().slice(0, 8)}`,
        name: "Ravi Kumar",
        phone: `+9197${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
        tradeLabel: "Pipe welder",
        preferredCountryCode: "AE",
        status,
        statusChangedAt,
        consentToContact: true,
        placedOrganizationId,
      })
      .returning({ id: s.cvSubmissions.id, code: s.cvSubmissions.code });
    return row!;
  }

  const help = (cvSubmissionId: string, kind: (typeof s.helpRequests.$inferInsert)["kind"], createdAt: Date, resolved?: (typeof s.helpRequests.$inferInsert)["outcome"]) =>
    db.insert(s.helpRequests).values({
      code: `VSG-HLP-${code()}`,
      source: "checkin_link",
      kind,
      cvSubmissionId,
      contactPhone: "+919800000001",
      createdAt,
      ...(resolved ? { status: "resolved" as const, outcome: resolved, resolvedAt: createdAt, resolutionNote: "Called the worker." } : {}),
    });

  // Employer A: placements in two years, every source, and enough to be a Concern.
  const A = await makeOrg("Scorecard Alpha");
  const B = await makeOrg("Scorecard Bravo");
  const C = await makeOrg("Scorecard Charlie");
  const partner = await makeOrg("Scorecard Partner", "recruitment_partner");

  const a1 = await makeCv(A.id, "departed", new Date(`${lastYear}-06-15T06:00:00.000Z`));
  const a2 = await makeCv(A.id, "departed", new Date(`${thisYear}-01-01T12:00:00.000Z`));
  const a3 = await makeCv(A.id, "selected", ago(3));
  const a4 = await makeCv(A.id, "departed", new Date(`${lastYear}-09-15T06:00:00.000Z`));
  await makeCv(B.id, "departed", ago(30));

  // Hiring pipeline: one joined this year, one still to join.
  const [wf] = await db.insert(s.applicationWorkflows).values({ key: `wf-scorecard-${tag}`, name: "Scorecard workflow" }).returning();
  const [stage] = await db.insert(s.workflowStages).values({ workflowId: wf!.id, key: "joined", name: "Joined", category: "joined", candidateLabel: "Joined", isTerminal: true }).returning();
  const [job] = await db.insert(s.jobs).values({ code: `JOB-SC-${tag}`, slug: `job-sc-${tag}`, title: "Pipe welder", organizationId: A.id }).returning();
  for (const [n, status, joinedOn] of [
    [1, "joined", `${thisYear}-01-02`],
    [2, "pending_joining", null],
  ] as const) {
    const { candidateId } = await createCandidate();
    const [app] = await db.insert(s.applications).values({ code: `APP-SC-${tag}-${n}`, jobId: job!.id, candidateId, currentStageId: stage!.id, workflowId: wf!.id }).returning();
    await db.insert(s.placements).values({ code: `PLC-SC-${tag}-${n}`, applicationId: app!.id, candidateId, jobId: job!.id, organizationId: A.id, placedOn: `${thisYear}-01-02`, joinedOn, status });
  }

  // Worker voice.
  await db.insert(s.employerFeedback).values([
    { cvSubmissionId: a1.id, code: code(), status: "answered", answeredAt: ago(50), workQuality: 4, conduct: 5, wouldRehire: true },
    { cvSubmissionId: a2.id, code: code(), status: "answered", answeredAt: ago(40), workQuality: 2, conduct: 3, wouldRehire: false },
    { cvSubmissionId: a4.id, code: code(), status: "sent", sentAt: ago(5) },
  ]);
  await db.insert(s.workerReviews).values([
    { cvSubmissionId: a1.id, displayName: "Ravi K.", trade: "Pipe welder", rating: 2, body: "Salary came late twice." },
    { cvSubmissionId: a2.id, displayName: "Suresh P.", trade: "Pipe welder", rating: 5, body: "Spam text", status: "rejected" },
  ]);
  await db.insert(s.workerCheckins).values({ cvSubmissionId: a2.id, dayMark: 30, code: code(), status: "answered", answeredAt: ago(10), reachedSafely: true, paidOnTime: false, treatedWell: true });
  await db.insert(s.workerReturns).values({
    cvSubmissionId: a1.id,
    status: "available",
    source: "staff",
    returnedOn: isoDate(ago(60)),
    contractEndsOn: isoDate(ago(-200)),
    availableFrom: isoDate(ago(30)),
    availableSince: ago(30),
    workerNote: "Came home early.",
  });

  // Welfare: a1 needs help about salary (a problem); a2 is sick (not the employer's doing) and has an old passport case;
  // a3's request was closed as not needed. a2 also says the contract is different and the salary was late; a4's
  // contract difference was closed as Not fixed. Workers with a problem: a1, a2, a4.
  await help(a1.id, "salary", ago(20));
  await help(a2.id, "health", ago(20));
  await help(a2.id, "passport", ago(900), "helped");
  await help(a3.id, "unsafe", ago(20), "not_needed");
  await db.insert(s.workerContractChecks).values([
    { cvSubmissionId: a2.id, answer: "no", source: "checkin", status: "open", answeredAt: ago(15) },
    { cvSubmissionId: a4.id, organizationId: A.id, answer: "not_sure", source: "staff", status: "resolved", outcome: "not_fixed", answeredAt: ago(40), resolvedAt: ago(5) },
  ]);
  const salaryMonth = `${isoDate(ago(40)).slice(0, 7)}-01`;
  await db.insert(s.workerSalaryChecks).values([
    { cvSubmissionId: a2.id, organizationId: A.id, salaryMonth, status: "open", answer: "late", source: "checkin", answeredAt: ago(10) },
    { cvSubmissionId: a3.id, salaryMonth, status: "resolved", answer: "not_paid", source: "staff", answeredAt: ago(10), outcome: "no_problem", resolvedAt: ago(9) },
  ]);

  // Business: an active Watch flag and a cleared Do not send flag; requirements; invoices in two currencies.
  await db.insert(s.employerWatchFlags).values([
    { organizationId: A.id, level: "watch", reason: "late_pay", details: `Paid 40 days late (scorecard ${tag})`, flaggedByUserId: adminUser.id, createdAt: ago(30) },
    {
      organizationId: A.id,
      level: "do_not_send",
      reason: "abuse",
      details: `Supervisor shouted at workers (scorecard ${tag})`,
      flaggedByUserId: adminUser.id,
      createdAt: ago(200),
      clearedAt: ago(100),
      clearedByUserId: adminUser.id,
      clearReason: "Supervisor replaced.",
    },
  ]);
  const requirement = (status: (typeof s.requirementRequests.$inferInsert)["status"], totalPositions: number) => ({
    code: `VSG-REQ-${code()}`,
    organizationId: A.id,
    source: "staff_entry" as const,
    title: `Pipe welders ${status}`,
    contactName: "HR desk",
    totalPositions,
    status,
    submittedAt: status === "draft" ? null : ago(90),
  });
  await db.insert(s.requirementRequests).values([requirement("filled", 4), requirement("cancelled", 2), requirement("draft", 10)]);
  const party = { buyerSnapshot: { legalName: "Scorecard Alpha" }, sellerSnapshot: { legalName: "Venkat Sai Global" } };
  await db.insert(s.invoices).values([
    { currency: "INR", organizationId: A.id, code: `INV-SC-${code()}`, status: "overdue", subtotalMinor: 500_000, totalMinor: 500_000, issuedAt: ago(130), dueAt: new Date(ago(100).getTime() - 3_600_000), ...party },
    { currency: "USD", organizationId: A.id, code: `INV-SC-${code()}`, status: "paid", subtotalMinor: 100_000, totalMinor: 100_000, amountPaidMinor: 100_000, issuedAt: ago(80), dueAt: ago(60), paidAt: ago(20), ...party },
    { currency: "INR", organizationId: A.id, status: "draft", subtotalMinor: 9_000, totalMinor: 9_000, dueAt: ago(400) },
  ]);

  // ---------------------------------------------------------------- tests
  it("adds up employer A from every source, per year and per currency", async () => {
    const sc = (await getEmployerScorecard(admin, A.id, now))!;
    expect(sc.organization).toMatchObject({ id: A.id, name: A.name });
    expect(sc.thresholds).toEqual({ lookbackMonths: 24, concernWorkers: 3, overdueWatchDays: 30, overdueConcernDays: 90 });

    expect(sc.placed).toEqual({
      byYear: [
        { year: thisYear, cv: 1, pipeline: 1, total: 2 },
        { year: lastYear, cv: 2, pipeline: 0, total: 2 },
      ],
      total: 4,
      thisYear: 2,
      cvInProgress: 1,
      pipelineInProgress: 1,
      replacementsNeeded: 0,
      lastPlacedAt: new Date(`${thisYear}-01-02T00:00:00.000Z`),
    });
    expect(sc.feedback).toEqual({ answered: 2, avgWorkQuality: 3, avgConduct: 4, wouldRehireYes: 1, wouldRehireNo: 1, waiting: 1 });
    expect(sc.reviews).toMatchObject({ count: 1, avgRating: 2, lowRatings: 1 });
    expect(sc.reviews?.recent?.map((r) => r.rating)).toEqual([2]);
    expect(sc.checkins).toEqual({ answered: 1, notPaidOnTime: 1, notTreatedWell: 0, problemWorkersInWindow: 1 });

    expect(sc.help).toMatchObject({ total: 4, open: 2, problemWorkersInWindow: 1 });
    const kind = (k: string) => sc.help?.kinds.find((row) => row.kind === k);
    expect(kind("salary")).toEqual({ kind: "salary", inWindow: 1, allTime: 1, open: 1, countsAsProblem: true });
    expect(kind("health")).toMatchObject({ inWindow: 1, countsAsProblem: false });
    expect(kind("passport")).toMatchObject({ inWindow: 0, allTime: 1, open: 0, countsAsProblem: true });
    expect(kind("unsafe")).toMatchObject({ inWindow: 1, open: 0, countsAsProblem: true });
    expect(sc.help?.recent).toHaveLength(4);

    expect(sc.contracts).toMatchObject({ answers: { yes: 0, no: 1, not_sure: 1 }, open: 1, outcomes: { not_fixed: 1 }, notFixedInWindow: 1, problemWorkersInWindow: 2 });
    expect(sc.contracts?.recent?.map((r) => r.cv.code).sort()).toEqual([a2.code, a4.code].sort());
    expect(sc.salary).toEqual({ problemReports: 1, problemReportsInWindow: 1, workers: 1, workersInWindow: 1, open: 1, byAnswer: { late: 1, not_paid: 0, paid_less: 0 } });
    expect(sc.returns).toMatchObject({ total: 1, available: 1, abroad: 0, closed: 0, backBeforeContractEnd: 1, redeployed: 0 });
    expect(sc.returns?.recent?.[0]).toMatchObject({ cv: { id: a1.id }, workerNote: "Came home early." });

    // The cleared Do not send flag stays in the history but no longer sets the level.
    expect(sc.watch?.level).toBe("watch");
    expect(sc.watch?.history.map((h) => h.level)).toEqual(["watch", "do_not_send"]);
    for (const row of sc.watch?.history ?? []) {
      expect(row).not.toHaveProperty("details");
      expect(row).not.toHaveProperty("clearReason");
    }
    expect(sc.requirements).toMatchObject({ byStatus: { filled: 1, cancelled: 1 }, total: 2, positions: 6 });
    expect(sc.requirements.recent).toHaveLength(2);

    expect(sc.payments).toEqual([
      { currency: "INR", issued: 1, open: 1, outstandingMinor: 500_000, oldestDaysPastDue: 100, paidInWindow: 0, paidLate: 0, avgDaysLate: null },
      { currency: "USD", issued: 1, open: 0, outstandingMinor: 0, oldestDaysPastDue: null, paidInWindow: 1, paidLate: 1, avgDaysLate: 40 },
    ]);
    expect(sc.facts).toEqual({ placedTotal: 4, watchLevel: "watch", problemWorkers: 3, contractNotFixed: 1, oldestOverdueDays: 100, avgDaysLatePaid: 40 });
  });

  it("makes A a Concern with every reason and its numbers, Concern reasons first", async () => {
    const sc = (await getEmployerScorecard(admin, A.id, now))!;
    expect(sc.signal.signal).toBe("concern");
    expect(sc.signal.reasons.map((r) => `${r.level}:${r.code}`)).toEqual([
      "concern:contract_not_fixed",
      "concern:problem_workers",
      "concern:overdue_invoice",
      "watch:watch_flag",
      "watch:late_payments",
    ]);
    expect(sc.signal.reasons.map((r) => r.text)).toContain("3 different workers had a problem in the last 24 months (Concern from 3).");
    expect(sc.signal.reasons.map((r) => r.text)).toContain("An unpaid invoice is 100 days past its due date (Concern from 90 days).");
    expect(await getEmployerSignal(admin, A.id, now)).toMatchObject({ signal: "concern", placedTotal: 4, placedThisYear: 2 });
  });

  it("calls B Good and C Not enough history, and never scores a non-employer or unknown organisation", async () => {
    expect(await getEmployerSignal(admin, B.id, now)).toMatchObject({ signal: "good", placedTotal: 1 });
    const c = (await getEmployerScorecard(admin, C.id, now))!;
    expect(c.signal.signal).toBe("no_history");
    expect(c.placed.total).toBe(0);
    expect(c.payments).toEqual([]);
    expect(await getEmployerScorecard(admin, partner.id, now)).toBeNull();
    expect(await getEmployerSignal(admin, randomUUID(), now)).toBeNull();
  });

  it("lists, counts, filters and sorts the employers", async () => {
    const page = { page: 1, pageSize: 50, offset: 0 };
    const list = await listEmployerScorecards(admin, { tab: "all", q: tag, sort: { by: "signal", dir: "desc" }, page }, now);
    expect(list.page.items.map((r) => r.id)).toEqual([A.id, B.id, C.id]);
    expect(list.counts).toEqual({ all: 3, concern: 1, watch: 0, good: 1, no_history: 1 });
    expect(list.truncated).toBe(false);
    expect(list.page.items[0]).toMatchObject({ signal: "concern", placedTotal: 4, placedThisYear: 2, problemWorkers: 3, watchLevel: "watch", oldestOverdueDays: 100 });
    expect(list.page.items[0]?.firstReason).toBe("1 contract check was closed as Not fixed in the last 24 months.");

    const good = await listEmployerScorecards(admin, { tab: "good", q: tag, sort: { by: "signal", dir: "desc" }, page }, now);
    expect(good.page.items.map((r) => r.id)).toEqual([B.id]);
    expect(good.page.total).toBe(1);
    expect(good.counts.all).toBe(3);

    const byName = await listEmployerScorecards(admin, { tab: "all", q: `Charlie ${tag}`, sort: { by: "name", dir: "asc" }, page }, now);
    expect(byName.page.items.map((r) => r.id)).toEqual([C.id]);
    const byPlaced = await listEmployerScorecards(admin, { tab: "all", q: tag, sort: { by: "placed", dir: "asc" }, page }, now);
    expect(byPlaced.page.items.map((r) => r.id)).toEqual([C.id, B.id, A.id]);
  });

  it("shows the same signal to every allowed viewer but leaves out what their permissions do not cover", async () => {
    const sc = (await getEmployerScorecard(orgsOnly, A.id, now))!;
    expect(sc.signal.signal).toBe("concern");
    expect(sc.facts.problemWorkers).toBe(3);
    expect(sc.can).toMatchObject({ openCv: false, manageWorkers: false, openRequirements: false, seeMoney: false, openEmployer: true, addToWatch: false });
    expect(sc.help?.recent).toBeNull();
    expect(sc.reviews?.recent).toBeNull();
    expect(sc.returns?.recent).toBeNull();
    expect(sc.requirements.recent).toBeNull();
    expect(sc.payments).toBeNull();
    // Per-worker contract answers need candidates.manage, like the contract problems page; the counts stay.
    expect(sc.contracts?.recent).toBeNull();
    expect(sc.contracts).toMatchObject({ answers: { yes: 0, no: 1, not_sure: 1 }, notFixedInWindow: 1 });

    await expect(getEmployerScorecard(outsider, A.id, now)).rejects.toMatchObject({ code: "forbidden" });
    await expect(getEmployerSignal(outsider, A.id, now)).rejects.toMatchObject({ code: "forbidden" });
    await expect(listEmployerScorecards(outsider, { tab: "all", sort: { by: "signal", dir: "desc" }, page: { page: 1, pageSize: 50, offset: 0 } }, now)).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it("leaves out a switched-off source and what it counted", async () => {
    await setFeatureFlag("ops.help_requests", false, null);
    try {
      const sc = (await getEmployerScorecard(admin, A.id, now))!;
      expect(sc.help).toBeNull();
      expect(sc.facts.problemWorkers).toBe(2);
      expect(sc.signal.reasons.find((r) => r.code === "problem_workers")).toEqual({
        code: "problem_workers",
        level: "watch",
        text: "2 different workers had a problem in the last 24 months (Concern from 3).",
      });
      // Good never claims every record while a source was not read.
      expect((await getEmployerSignal(admin, B.id, now))?.reasons[0]?.text).toBe("1 worker placed with this employer, and nothing in the records we read reached a Watch or Concern limit.");
    } finally {
      await setFeatureFlag("ops.help_requests", true, null);
    }

    await setFeatureFlag("ops.employer_watch", false, null);
    try {
      const sc = (await getEmployerScorecard(admin, A.id, now))!;
      expect(sc.watch).toBeNull();
      expect(sc.facts.watchLevel).toBeNull();
      expect(sc.can.addToWatch).toBe(false);
      expect(sc.signal.reasons.map((r) => r.code)).not.toContain("watch_flag");
    } finally {
      await setFeatureFlag("ops.employer_watch", true, null);
    }

    await setFeatureFlag("ops.salary_checks", false, null);
    try {
      const sc = (await getEmployerScorecard(admin, A.id, now))!;
      expect(sc.salary).toBeNull();
      expect(sc.facts.problemWorkers).toBe(3);
    } finally {
      await setFeatureFlag("ops.salary_checks", true, null);
    }
  });

  it("follows the Concern workers setting", async () => {
    await setSetting("employer_scorecard.concern_workers", 5, null);
    try {
      const sc = (await getEmployerScorecard(admin, A.id, now))!;
      expect(sc.thresholds.concernWorkers).toBe(5);
      expect(sc.signal.reasons.find((r) => r.code === "problem_workers")).toMatchObject({ level: "watch", text: "3 different workers had a problem in the last 24 months (Concern from 5)." });
      expect(sc.signal.signal).toBe("concern");
    } finally {
      await setSetting("employer_scorecard.concern_workers", previousConcernWorkers, null);
    }
  });
});
