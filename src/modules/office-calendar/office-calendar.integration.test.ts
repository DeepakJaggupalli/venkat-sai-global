/**
 * Integration tests for the office calendar against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_calendar
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_calendar npx vitest run --project integration src/modules/office-calendar
 *   node scripts/test-db.mjs vsg_test_calendar --drop
 * Counts are compared with a baseline taken before the fixtures, so the file also passes on a database other test
 * files (or an earlier run) have used.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Office calendar (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { eq, inArray } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createCandidate, createFileRow, createUser, reloadUser, staffContext } = await import("@/modules/organizations/testing");
  const { loadStaffContextForUser } = await import("@/modules/privacy/staff-context");
  const { eraseAccount } = await import("@/modules/privacy/erasure");
  const queries = await import("./queries");
  const service = await import("./service");
  const { loadCalendarItems, SOURCE_LOADERS } = await import("./sources");
  const { readFeedToken } = await import("./tokens");
  const { FEED_LINK_DAYS } = await import("./rules");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type FeatureKey = import("@/config/features").FeatureKey;
  type StillOpen = import("./types").StillOpen;
  type CmsEntryStatus = import("@/db/schema/content").CmsEntryStatus;

  const NOW = new Date("2026-12-11T06:30:00.000Z"); // 12:00 in India
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const ZONE = "Asia/Kolkata";
  const VENUE = "Venkat Sai office, Visakhapatnam";
  const EMPLOYER = "Al Noor Contracting";
  const MEETING_URL = "https://meet.example.invalid/vsg-interview-room";
  const FLAGS: FeatureKey[] = ["ops.office_calendar", "ops.office_calendar_feed", "ops.employer_papers", "ops.returning_workers", "content.events"];
  const TWO_FACTOR_KEY = "security.require_staff_2fa";
  const DECEMBER = { view: "month", date: "2026-12-15", types: undefined } as const;
  // Shared rows this file changes; put back afterwards so other test files see the database as they left it.
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];

  const tag = () => randomUUID().slice(0, 8).toUpperCase();
  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const code = async (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string }) => e.code ?? String(e));

  let admin: StaffContext;
  /** "Still open" before this file's rows: rows other test files left behind are counted in it. */
  let baseline: StillOpen;
  type Fixture =
    | "leadLate"
    | "leadEarly"
    | "leadWon"
    | "leadOverdue"
    | "passport"
    | "passportClosed"
    | "departed"
    | "departedUndone"
    | "departedAgain"
    | "task"
    | "taskDone"
    | "taskOther"
    | "help"
    | "helpResolved"
    | "slotTest"
    | "slotInterview"
    | "slotEarly"
    | "slotCancelled"
    | "interview"
    | "interviewCancelled"
    | "interviewLinked"
    | "assessment"
    | "mobilisationPlanned"
    | "mobilisationDeparted"
    | "requirementOpen"
    | "requirementClosed"
    | "paperOpen"
    | "paperClosed"
    | "contractEnd"
    | "eventDraft"
    | "eventScheduled"
    | "eventPublished"
    | "eventDeleted"
    | "eventArchived"
    | "eventMalformed";
  const fx = {} as Record<Fixture, string>;
  const codes = {} as Record<
    "leadLate" | "leadEarly" | "passport" | "departed" | "interview" | "assessment" | "mobilisationPlanned" | "mobilisationDeparted" | "requirementOpen" | "contractEnd",
    string
  >;

  async function staffUser(name: string) {
    const user = await createUser({ isStaff: true, displayName: name });
    await db.update(s.users).set({ timezone: ZONE }).where(eq(s.users.id, user.id));
    return reloadUser(user.id);
  }

  async function lead(at: Date, status: (typeof s.leads.$inferInsert)["status"] = "new") {
    const leadCode = `VSG-LEAD-T${tag()}`;
    const [row] = await db
      .insert(s.leads)
      .values({ code: leadCode, type: "employer", source: "website_form", status, name: "Ramesh Kumar", phone: "+919876543210", organizationName: "Gulf Builders", nextFollowUpAt: at })
      .returning({ id: s.leads.id });
    return { id: row!.id, code: leadCode };
  }

  async function cv(values: Partial<typeof s.cvSubmissions.$inferInsert>) {
    const cvCode = `VSG-CV-T${tag()}`;
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({ code: cvCode, name: "Suresh Babu", phone: phone(), tradeLabel: "Pipe welder", consentToContact: true, ...values })
      .returning({ id: s.cvSubmissions.id });
    return { id: row!.id, code: cvCode };
  }

  async function departedOn(submissionId: string, at: Date) {
    await db.insert(s.cvSubmissionStageEvents).values({ submissionId, fromStatus: "ticket", toStatus: "departed", createdAt: at });
  }

  async function task(assignee: string, dueAt: Date, status: "todo" | "done" = "todo") {
    const [row] = await db
      .insert(s.tasks)
      .values({ title: "Call Ramesh about visa", status, priority: "high", dueAt, assignedToUserId: assignee, completedAt: status === "done" ? NOW : null })
      .returning({ id: s.tasks.id });
    return row!.id;
  }

  async function help(cvSubmissionId: string, createdAt: Date, resolved = false) {
    const [row] = await db
      .insert(s.helpRequests)
      .values({
        code: `VSG-HELP-T${tag()}`,
        source: "checkin_link",
        kind: "salary",
        cvSubmissionId,
        contactPhone: phone(),
        createdAt,
        ...(resolved ? { status: "resolved" as const, resolvedAt: NOW, outcome: "helped" as const, resolutionNote: "Sorted" } : {}),
      })
      .returning({ id: s.helpRequests.id });
    return row!.id;
  }

  async function slot(values: Pick<typeof s.bookingSlots.$inferInsert, "kind" | "title" | "date" | "startTime"> & Partial<typeof s.bookingSlots.$inferInsert>) {
    const [row] = await db
      .insert(s.bookingSlots)
      .values({ code: `VSG-SLT-T${tag()}`, trade: "Pipe welder", venue: VENUE, capacity: 10, ...values })
      .returning({ id: s.bookingSlots.id });
    return row!.id;
  }

  /** A candidate whose account name is `name` (interviews, tests and travel show it on the web, never in a link). */
  async function candidate(name: string) {
    return (await createCandidate(await createUser({ displayName: name }))).candidateId;
  }

  async function requirement(status: "sourcing" | "closed", joiningBy: string) {
    const reqCode = `VSG-REQ-T${tag()}`;
    const [row] = await db
      .insert(s.requirementRequests)
      .values({ code: reqCode, source: "staff_entry", title: "Pipe welders for Doha", contactName: "HR manager", totalPositions: 4, status, organizationName: "Gulf Builders", joiningBy, submittedAt: NOW })
      .returning({ id: s.requirementRequests.id });
    return { id: row!.id, code: reqCode };
  }

  async function paper(requirementId: string, expiresOn: string) {
    const fileId = await createFileRow({ purpose: "employer_paper", ownerUserId: admin.user.id });
    const [row] = await db
      .insert(s.employerPapers)
      .values({ requirementId, kind: "demand_letter", fileId, expiresOn, referenceNumber: "DL-REF-7781" })
      .returning({ id: s.employerPapers.id });
    return row!.id;
  }

  async function event(title: string, status: CmsEntryStatus, startsAt: string, extra: Partial<typeof s.cmsEntries.$inferInsert> = {}) {
    const endsAt = /^\d{4}-\d{2}-\d{2}T/.test(startsAt) ? new Date(new Date(startsAt).getTime() + 3 * HOUR).toISOString() : startsAt;
    const [row] = await db
      .insert(s.cmsEntries)
      .values({
        collection: "events",
        slug: `calendar-event-${tag().toLowerCase()}`,
        title,
        status,
        data: { startsAt, endsAt, timezone: ZONE, format: "in_person", eventType: "job_fair", venue: { name: "Venkat Sai office", city: "Visakhapatnam" } },
        ...(status === "published" ? { publishedAt: NOW, publishedVersion: 1 } : {}),
        ...(status === "scheduled" ? { scheduledVersion: 1, publishAt: new Date("2026-12-20T00:00:00Z") } : {}),
        ...extra,
      })
      .returning({ id: s.cmsEntries.id });
    return row!.id;
  }

  /** A staff member whose permissions come from a platform role in user_roles, as the feed route reads them. */
  async function roleStaff(name: string, permissions: string[]) {
    const user = await staffUser(name);
    const [role] = await db
      .insert(s.roles)
      .values({ scope: "platform", key: `calendar_test_${tag().toLowerCase()}`, name: `Calendar test ${name}`, permissions })
      .returning({ id: s.roles.id });
    await db.insert(s.userRoles).values({ userId: user.id, roleId: role!.id });
    const ctx = await loadStaffContextForUser(user.id);
    return { user, roleId: role!.id, ctx: ctx! };
  }

  const tokenOf = (url: string) => new URL(url).pathname.split("/").pop()!;
  const feedOf = (url: string, at: Date = NOW) => service.buildFeed(readFeedToken(tokenOf(url), at)!, at);
  const feedRow = async (userId: string) => (await db.select().from(s.staffCalendarFeeds).where(eq(s.staffCalendarFeeds.userId, userId)))[0];
  const keys = (items: { key: string }[]) => items.map((i) => i.key);
  const sources = (items: { source: string }[]) => new Set(items.map((i) => i.source));

  beforeAll(async () => {
    savedFlags = await db.select().from(s.featureFlags).where(inArray(s.featureFlags.key, FLAGS));
    savedSettings = await db.select().from(s.platformSettings).where(eq(s.platformSettings.key, TWO_FACTOR_KEY));
    for (const key of FLAGS) await setFeatureFlag(key, true, null);
    await setSetting(TWO_FACTOR_KEY, false, null);

    admin = staffContext(await staffUser("Calendar admin"));
    const other = await staffUser("Someone else");
    baseline = await queries.getStillOpen(admin, NOW);

    // 23:30 on 14 December and 00:10 on 15 December in India: two different days.
    const late = await lead(new Date("2026-12-14T18:00:00Z"));
    const early = await lead(new Date("2026-12-14T18:40:00Z"));
    fx.leadLate = late.id;
    codes.leadLate = late.code;
    fx.leadEarly = early.id;
    codes.leadEarly = early.code;
    fx.leadWon = (await lead(new Date("2026-12-16T05:00:00Z"), "won")).id;
    fx.leadOverdue = (await lead(new Date("2026-12-01T05:00:00Z"))).id;

    const passport = await cv({ status: "visa", passportExpiry: "2026-12-20" });
    fx.passport = passport.id;
    codes.passport = passport.code;
    fx.passportClosed = (await cv({ status: "not_suitable", passportExpiry: "2026-12-21" })).id;

    // Departed at 20:00 UTC on 15 December: 16 December in India.
    const departed = await cv({ status: "departed" });
    fx.departed = departed.id;
    codes.departed = departed.code;
    await departedOn(departed.id, new Date("2026-12-15T20:00:00Z"));
    // A departure that was undone (the CV moved back): not a travel date.
    fx.departedUndone = (await cv({ status: "ticket" })).id;
    await departedOn(fx.departedUndone, new Date("2026-12-15T09:00:00Z"));
    // Moved to Departed in December, back, and to Departed again in January: only the January move is a travel date.
    fx.departedAgain = (await cv({ status: "departed" })).id;
    await departedOn(fx.departedAgain, new Date("2026-12-02T05:00:00Z"));
    await departedOn(fx.departedAgain, new Date("2027-01-20T05:00:00Z"));

    fx.task = await task(admin.user.id, new Date("2026-12-18T05:00:00Z"));
    fx.taskDone = await task(admin.user.id, new Date("2026-12-18T06:00:00Z"), "done");
    fx.taskOther = await task(other.id, new Date("2026-12-18T07:00:00Z"));
    await task(admin.user.id, new Date("2020-01-06T05:00:00Z")); // Overdue for "Still open".

    fx.help = await help(passport.id, new Date("2026-12-10T05:00:00Z"));
    fx.helpResolved = await help(departed.id, new Date("2026-12-10T06:00:00Z"), true);

    // Test, training and interview days (venue times, India).
    fx.slotTest = await slot({ kind: "trade_test", title: "6G pipe welding test", date: "2026-12-17", startTime: "10:00", endTime: "13:00" });
    fx.slotInterview = await slot({ kind: "interview", title: "Pipe welders for Doha", date: "2026-12-18", startTime: "09:30", capacity: 20, employerName: EMPLOYER });
    // 05:00 on 20 December in India is still 19 December in London.
    fx.slotEarly = await slot({ kind: "training", title: "Scaffolding safety early batch", trade: "Scaffolder", date: "2026-12-20", startTime: "05:00" });
    fx.slotCancelled = await slot({ kind: "training", title: "Rigging basics", date: "2026-12-19", startTime: "10:00", status: "cancelled", cancelledAt: NOW, cancelReason: "Trainer unwell" });

    // Interviews and a trade test, through the hiring pipeline.
    const run = tag();
    await db.insert(s.countries).values({ code: "QA", name: "Qatar", isDestination: true }).onConflictDoNothing();
    const [org] = await db
      .insert(s.organizations)
      .values({ type: "employer", name: `Calendar Employer ${run}`, slug: `calendar-employer-${run.toLowerCase()}`, status: "verified" })
      .returning({ id: s.organizations.id });
    const [workflow] = await db.insert(s.applicationWorkflows).values({ key: `wf-calendar-${run.toLowerCase()}`, name: "Calendar workflow" }).returning({ id: s.applicationWorkflows.id });
    const [stage] = await db
      .insert(s.workflowStages)
      .values({ workflowId: workflow!.id, key: "interview", name: "Interview", category: "interview", candidateLabel: "Interview" })
      .returning({ id: s.workflowStages.id });
    const [job] = await db
      .insert(s.jobs)
      .values({ code: `VSG-JOB-T${run}`, slug: `calendar-job-${run.toLowerCase()}`, title: "Pipe welder for Doha", organizationId: org!.id })
      .returning({ id: s.jobs.id });
    const application = async (candidateId: string) => {
      const [row] = await db
        .insert(s.applications)
        .values({ code: `VSG-APP-T${tag()}`, jobId: job!.id, candidateId, currentStageId: stage!.id, workflowId: workflow!.id })
        .returning({ id: s.applications.id });
      return row!.id;
    };
    const interview = async (applicationId: string, start: Date, values: Partial<typeof s.interviews.$inferInsert> = {}) => {
      const interviewCode = `VSG-INT-T${tag()}`;
      const [row] = await db
        .insert(s.interviews)
        .values({ code: interviewCode, applicationId, roundName: "Technical round", mode: "video", scheduledStart: start, scheduledEnd: new Date(start.getTime() + HOUR), timezone: ZONE, meetingUrl: MEETING_URL, ...values })
        .returning({ id: s.interviews.id });
      return { id: row!.id, code: interviewCode };
    };

    // Two rounds of one application: the second was called off.
    const ramana = await application(await candidate("Venkata Ramana"));
    const first = await interview(ramana, new Date("2026-12-21T05:30:00Z"));
    fx.interview = first.id;
    codes.interview = first.code;
    fx.interviewCancelled = (await interview(ramana, new Date("2026-12-21T08:00:00Z"), { roundNumber: 2, status: "cancelled", cancelledAt: NOW })).id;

    const srinivas = await candidate("Srinivas Rao");
    const assessmentCode = `VSG-SKA-T${tag()}`;
    const [assessment] = await db
      .insert(s.skillAssessments)
      .values({ code: assessmentCode, candidateId: srinivas, trade: "Pipe welder", position: "6G", location: "Workshop bay 2", scheduledAt: new Date("2026-12-22T05:30:00Z") })
      .returning({ id: s.skillAssessments.id });
    fx.assessment = assessment!.id;
    codes.assessment = assessmentCode;
    fx.interviewLinked = (await interview(await application(srinivas), new Date("2026-12-22T05:30:00Z"), { mode: "trade_test", meetingUrl: null, skillAssessmentId: assessment!.id })).id;

    // Travel: one planned, one departed at 20:00 UTC on 14 December (15 December in India).
    const mobilisation = async (name: string, values: Partial<typeof s.mobilisationRecords.$inferInsert>) => {
      const candidateId = await candidate(name);
      const [placement] = await db
        .insert(s.placements)
        .values({ code: `VSG-PLC-T${tag()}`, applicationId: await application(candidateId), candidateId, jobId: job!.id, organizationId: org!.id, placedOn: "2026-11-01" })
        .returning({ id: s.placements.id });
      const mobCode = `VSG-MOB-T${tag()}`;
      const [row] = await db
        .insert(s.mobilisationRecords)
        .values({ code: mobCode, placementId: placement!.id, destinationCountryCode: "QA", flightDetails: "QR 501 seat 23A", ...values })
        .returning({ id: s.mobilisationRecords.id });
      return { id: row!.id, code: mobCode };
    };
    const planned = await mobilisation("Naveen Kumar", { status: "travel_booked", travelDate: "2026-12-23" });
    fx.mobilisationPlanned = planned.id;
    codes.mobilisationPlanned = planned.code;
    const flown = await mobilisation("Prasad Reddy", { status: "departed", travelDate: "2026-12-14", departedAt: new Date("2026-12-14T20:00:00Z") });
    fx.mobilisationDeparted = flown.id;
    codes.mobilisationDeparted = flown.code;

    // Requirement dates: an open requirement and a closed one, each with a joining date and an expiring paper.
    const open = await requirement("sourcing", "2026-12-24");
    fx.requirementOpen = open.id;
    codes.requirementOpen = open.code;
    fx.requirementClosed = (await requirement("closed", "2026-12-24")).id;
    fx.paperOpen = await paper(open.id, "2026-12-26");
    fx.paperClosed = await paper(fx.requirementClosed, "2026-12-26");

    // A worker abroad whose contract ends.
    const abroad = await cv({ status: "departed" });
    codes.contractEnd = abroad.code;
    const [ending] = await db
      .insert(s.workerReturns)
      .values({ cvSubmissionId: abroad.id, status: "abroad", source: "staff", contractEndsOn: "2026-12-28" })
      .returning({ id: s.workerReturns.id });
    fx.contractEnd = ending!.id;

    // CMS events: only live English entries with a readable start.
    fx.eventDraft = await event("Welder job fair Vizag", "draft", "2026-12-29T04:30:00.000Z");
    fx.eventScheduled = await event("Gulf hiring drive Vizag", "scheduled", "2026-12-30T04:30:00.000Z");
    fx.eventPublished = await event("Open day at the test centre", "published", "2026-12-31T04:30:00.000Z");
    fx.eventDeleted = await event("Deleted fair", "published", "2026-12-29T06:00:00.000Z", { deletedAt: NOW });
    fx.eventArchived = await event("Archived fair", "archived", "2026-12-29T07:00:00.000Z");
    fx.eventMalformed = await event("Fair typed by hand", "draft", "29/12/2026 10:00");
  });

  afterAll(async () => {
    await db.delete(s.featureFlags).where(inArray(s.featureFlags.key, FLAGS));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await db.delete(s.platformSettings).where(eq(s.platformSettings.key, TWO_FACTOR_KEY));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await pool.end();
  });

  describe("the calendar page", () => {
    it("runs every source for a super admin and shows only live dates", async () => {
      const page = await queries.getCalendarPage(admin, DECEMBER, NOW);
      expect(page.failed).toEqual([]);
      expect(page.truncated).toEqual([]);
      expect(page.visibleTypes).toEqual(["interview", "trade_test", "training", "travel", "requirement", "contract_end", "passport", "help_request", "follow_up", "event"]);
      expect(page).toMatchObject({ view: "month", anchor: "2026-12-01", from: "2026-11-30", to: "2027-01-03", zone: ZONE, today: "2026-12-11", allSelected: true, typesParam: null });
      expect(page.weeks).toHaveLength(5);

      const shown = keys(page.items);
      for (const key of [
        `lead_follow_up:${fx.leadLate}`,
        `lead_follow_up:${fx.leadEarly}`,
        `cv_passport:${fx.passport}`,
        `cv_departure:${fx.departed}`,
        `staff_task:${fx.task}`,
        `help_request:${fx.help}`,
        `booking_slot:${fx.slotTest}`,
        `booking_slot:${fx.slotInterview}`,
        `booking_slot:${fx.slotEarly}`,
        `interview:${fx.interview}`,
        `skill_assessment:${fx.assessment}`,
        `mobilisation:${fx.mobilisationPlanned}`,
        `mobilisation:${fx.mobilisationDeparted}`,
        `requirement_joining:${fx.requirementOpen}`,
        `employer_paper:${fx.paperOpen}`,
        `contract_end:${fx.contractEnd}`,
        `cms_event:${fx.eventDraft}`,
        `cms_event:${fx.eventScheduled}`,
        `cms_event:${fx.eventPublished}`,
      ]) {
        expect(shown, key).toContain(key);
      }
      for (const key of [
        `lead_follow_up:${fx.leadWon}`,
        `cv_passport:${fx.passportClosed}`,
        `cv_departure:${fx.departedUndone}`,
        `cv_departure:${fx.departedAgain}`,
        `staff_task:${fx.taskDone}`,
        `staff_task:${fx.taskOther}`,
        `help_request:${fx.helpResolved}`,
        `booking_slot:${fx.slotCancelled}`,
        `interview:${fx.interviewCancelled}`,
        // Shown once, as the trade test, while trade tests are shown.
        `interview:${fx.interviewLinked}`,
        `requirement_joining:${fx.requirementClosed}`,
        `employer_paper:${fx.paperClosed}`,
        `cms_event:${fx.eventDeleted}`,
        `cms_event:${fx.eventArchived}`,
        `cms_event:${fx.eventMalformed}`,
      ]) {
        expect(shown, key).not.toContain(key);
      }
      const task = page.items.find((i) => i.key === `staff_task:${fx.task}`)!;
      expect(task).toMatchObject({ href: `/admin/tasks?task=${fx.task}`, type: "follow_up", allDay: false, date: "2026-12-18", status: { tone: "warning" } });
      expect(task.feedTitle).not.toContain("Ramesh");
    });

    it("turns each source's rows into items with the right kind, day, words and link", async () => {
      const page = await queries.getCalendarPage(admin, DECEMBER, NOW);
      const item = (key: string) => page.items.find((i) => i.key === key);

      expect(item(`booking_slot:${fx.slotTest}`)).toMatchObject({
        type: "trade_test",
        href: `/admin/bookings/${fx.slotTest}`,
        title: "Trade test: 6G pipe welding test",
        feedTitle: "Trade test: 6G pipe welding test",
        location: VENUE,
        allDay: false,
        date: "2026-12-17",
        start: new Date("2026-12-17T04:30:00Z"),
        end: new Date("2026-12-17T07:30:00Z"),
        ownTimeZone: ZONE,
      });
      // The employer of an interview day is for staff on the web only.
      const day = item(`booking_slot:${fx.slotInterview}`)!;
      expect(day).toMatchObject({ type: "interview", date: "2026-12-18", feedTitle: "Interview day: Pipe welders for Doha", detail: `0 of 20 seats booked · ${EMPLOYER}` });
      expect(day.feedTitle).not.toContain(EMPLOYER);
      expect(item(`booking_slot:${fx.slotEarly}`)).toMatchObject({ type: "training", date: "2026-12-20" });

      expect(item(`interview:${fx.interview}`)).toMatchObject({
        type: "interview",
        href: `/admin/interviews/${fx.interview}`,
        title: "Venkata Ramana: Technical round",
        feedTitle: `Interview ${codes.interview}: Technical round`,
        detail: "Pipe welder for Doha · Video call",
        location: null,
        date: "2026-12-21",
        ownTimeZone: ZONE,
      });
      expect(item(`skill_assessment:${fx.assessment}`)).toMatchObject({
        type: "trade_test",
        href: `/admin/assessments/${fx.assessment}`,
        title: "Srinivas Rao: Pipe welder test 6G",
        feedTitle: `Trade test ${codes.assessment}: Pipe welder`,
        detail: "Workshop bay 2",
        date: "2026-12-22",
      });

      expect(item(`mobilisation:${fx.mobilisationPlanned}`)).toMatchObject({
        type: "travel",
        href: `/admin/mobilisation/${fx.mobilisationPlanned}`,
        title: "Naveen Kumar: travels to Qatar",
        feedTitle: `Travel ${codes.mobilisationPlanned} to Qatar`,
        detail: "Travel booked",
        allDay: true,
        date: "2026-12-23",
      });
      expect(item(`mobilisation:${fx.mobilisationDeparted}`)).toMatchObject({ feedTitle: `Departed ${codes.mobilisationDeparted} to Qatar`, date: "2026-12-15" });

      expect(item(`requirement_joining:${fx.requirementOpen}`)).toMatchObject({
        type: "requirement",
        href: `/admin/requirements/${fx.requirementOpen}`,
        feedTitle: `Joining date: requirement ${codes.requirementOpen}`,
        detail: "Gulf Builders",
        allDay: true,
        date: "2026-12-24",
      });
      const paperItem = item(`employer_paper:${fx.paperOpen}`)!;
      expect(paperItem).toMatchObject({
        type: "requirement",
        href: `/admin/requirements/${fx.requirementOpen}`,
        title: `Demand letter expires: Pipe welders for Doha (${codes.requirementOpen})`,
        feedTitle: `Demand letter expires: requirement ${codes.requirementOpen}`,
        date: "2026-12-26",
        status: { label: "Expires", tone: "warning" },
      });
      expect(JSON.stringify(paperItem)).not.toContain("DL-REF-7781");

      expect(item(`contract_end:${fx.contractEnd}`)).toMatchObject({
        type: "contract_end",
        href: `/admin/returning-workers?tab=coming&q=${codes.contractEnd}`,
        feedTitle: `Contract ends: CV ${codes.contractEnd}`,
        allDay: true,
        date: "2026-12-28",
      });

      expect(item(`cms_event:${fx.eventDraft}`)).toMatchObject({
        type: "event",
        href: `/admin/content/events/${fx.eventDraft}`,
        feedTitle: "Welder job fair Vizag (draft)",
        detail: "Draft · Job fair",
        location: "Venkat Sai office, Visakhapatnam",
        date: "2026-12-29",
        status: { label: "Draft" },
      });
      // A scheduled event says so in the link too, as its web badge does.
      expect(item(`cms_event:${fx.eventScheduled}`)).toMatchObject({ feedTitle: "Gulf hiring drive Vizag (scheduled)", status: { label: "Scheduled" } });
      expect(item(`cms_event:${fx.eventPublished}`)).toMatchObject({ feedTitle: "Open day at the test centre", status: null, date: "2026-12-31" });
    });

    it("shows an interview that belongs to a trade test once", async () => {
      const both = keys((await queries.getCalendarPage(admin, { ...DECEMBER, types: "interview,trade_test" }, NOW)).items);
      expect(both).toContain(`skill_assessment:${fx.assessment}`);
      expect(both).not.toContain(`interview:${fx.interviewLinked}`);

      // Without trade tests the round shows as the interview it is.
      const interviewsOnly = keys((await queries.getCalendarPage(admin, { ...DECEMBER, types: "interview" }, NOW)).items);
      expect(interviewsOnly).toContain(`interview:${fx.interviewLinked}`);
      expect(interviewsOnly).toContain(`interview:${fx.interview}`);
      expect(interviewsOnly).not.toContain(`skill_assessment:${fx.assessment}`);
    });

    it("puts a CV's departure on its latest move to Departed only", async () => {
      const december = keys((await queries.getCalendarPage(admin, { ...DECEMBER, types: "travel" }, NOW)).items);
      expect(december).toContain(`cv_departure:${fx.departed}`);
      expect(december).not.toContain(`cv_departure:${fx.departedAgain}`);
      const january = await queries.getCalendarPage(admin, { view: "month", date: "2027-01-15", types: "travel" }, NOW);
      expect(january.items.find((i) => i.key === `cv_departure:${fx.departedAgain}`)?.date).toBe("2027-01-20");
    });

    it("puts each date on the viewer's own day", async () => {
      const day = (items: { key: string; date: string }[], key: string) => items.find((i) => i.key === key)?.date;
      const india = await queries.getCalendarPage(admin, { view: "agenda", date: "2026-12-11", types: undefined }, NOW);
      expect(day(india.items, `lead_follow_up:${fx.leadLate}`)).toBe("2026-12-14");
      expect(day(india.items, `lead_follow_up:${fx.leadEarly}`)).toBe("2026-12-15");
      expect(day(india.items, `cv_departure:${fx.departed}`)).toBe("2026-12-16");
      expect(day(india.items, `booking_slot:${fx.slotEarly}`)).toBe("2026-12-20");
      expect(day(india.items, `mobilisation:${fx.mobilisationDeparted}`)).toBe("2026-12-15");

      const london = { ...admin, user: { ...admin.user, timezone: "Europe/London" } };
      const uk = await queries.getCalendarPage(london, { view: "agenda", date: "2026-12-11", types: undefined }, NOW);
      expect(uk.zone).toBe("Europe/London");
      expect(day(uk.items, `lead_follow_up:${fx.leadLate}`)).toBe("2026-12-14");
      expect(day(uk.items, `lead_follow_up:${fx.leadEarly}`)).toBe("2026-12-14");
      expect(day(uk.items, `cv_departure:${fx.departed}`)).toBe("2026-12-15");
      expect(day(uk.items, `mobilisation:${fx.mobilisationDeparted}`)).toBe("2026-12-14");
      // A slot keeps its venue clock (and says so) but lands on the London day.
      expect(uk.items.find((i) => i.key === `booking_slot:${fx.slotEarly}`)).toMatchObject({ date: "2026-12-19", ownTimeZone: ZONE });
    });

    it("keeps to the chosen kinds and the week asked for", async () => {
      const page = await queries.getCalendarPage(admin, { view: "week", date: "2026-12-16", types: "passport,unknown" }, NOW);
      expect(page).toMatchObject({ from: "2026-12-14", to: "2026-12-20", selectedTypes: ["passport"], typesParam: ["passport"], allSelected: false });
      expect(sources(page.items)).toEqual(new Set(["cv_passport"]));
      expect(keys(page.items)).toContain(`cv_passport:${fx.passport}`);
      // The next week keeps the weekday the person was on.
      expect(page.nextHref).toBe("/admin/calendar?view=week&date=2026-12-23&types=passport");
    });

    it("shows each person only the sources whose pages they can open", async () => {
      const leadsOnly = staffContext(await staffUser("Lead desk"), ["leads.view"]);
      const page = await queries.getCalendarPage(leadsOnly, DECEMBER, NOW);
      expect(page.visibleTypes).toEqual(["follow_up"]);
      expect(sources(page.items)).toEqual(new Set(["lead_follow_up"]));
      expect(page.stillOpen).toEqual({ helpRequests: null, overdueTasks: 0, overdueFollowUps: baseline.overdueFollowUps! + 1 });

      const viewer = staffContext(await staffUser("CV viewer"), ["candidates.view"]);
      const cvPage = await queries.getCalendarPage(viewer, DECEMBER, NOW);
      expect(cvPage.visibleTypes).toEqual(["travel", "passport", "follow_up"]);
      expect(sources(cvPage.items)).toEqual(new Set(["cv_passport", "cv_departure"]));

      const recruiter = staffContext(await staffUser("Recruiter"), ["recruitment.view"]);
      expect(sources((await queries.getCalendarPage(recruiter, DECEMBER, NOW)).items)).toEqual(new Set(["interview", "skill_assessment", "mobilisation"]));

      const testDesk = staffContext(await staffUser("Test desk"), ["recruitment.assessments"]);
      expect(sources((await queries.getCalendarPage(testDesk, DECEMBER, NOW)).items)).toEqual(new Set(["booking_slot", "skill_assessment"]));

      const requirementsDesk = staffContext(await staffUser("Requirements desk"), ["requirements.view"]);
      expect(sources((await queries.getCalendarPage(requirementsDesk, DECEMBER, NOW)).items)).toEqual(new Set(["requirement_joining", "employer_paper"]));

      const contentDesk = staffContext(await staffUser("Content desk"), ["content.view"]);
      expect(sources((await queries.getCalendarPage(contentDesk, DECEMBER, NOW)).items)).toEqual(new Set(["cms_event"]));
    });

    it("drops the kinds whose switch is off", async () => {
      await setFeatureFlag("ops.returning_workers", false, null);
      await setFeatureFlag("content.events", false, null);
      await setFeatureFlag("ops.employer_papers", false, null);
      try {
        const page = await queries.getCalendarPage(admin, DECEMBER, NOW);
        expect(page.visibleTypes).not.toContain("contract_end");
        expect(page.visibleTypes).not.toContain("event");
        const shown = keys(page.items);
        expect(shown).not.toContain(`contract_end:${fx.contractEnd}`);
        expect(shown).not.toContain(`cms_event:${fx.eventPublished}`);
        // The papers switch hides the papers only: the requirement's joining date stays.
        expect(shown).not.toContain(`employer_paper:${fx.paperOpen}`);
        expect(shown).toContain(`requirement_joining:${fx.requirementOpen}`);
      } finally {
        await setFeatureFlag("ops.returning_workers", true, null);
        await setFeatureFlag("content.events", true, null);
        await setFeatureFlag("ops.employer_papers", true, null);
      }
    });

    it("says when a kind was cut short or could not be read, and still shows the rest", async () => {
      const on = new Set<FeatureKey>(FLAGS);
      const base = { from: "2026-12-01", to: "2026-12-31", zone: ZONE, now: NOW, forFeed: false, enabled: on };
      const cut = await loadCalendarItems(admin, { ...base, selected: ["follow_up"], limit: 1 });
      expect(cut.truncated).toEqual(["follow_up"]);

      const spy = vi.spyOn(SOURCE_LOADERS, "cv_passport").mockRejectedValueOnce(new Error("test: source down"));
      try {
        const broken = await loadCalendarItems(admin, { ...base, selected: ["passport", "follow_up"], limit: 300 });
        expect(broken.failed).toEqual(["passport"]);
        expect(keys(broken.items)).toContain(`lead_follow_up:${fx.leadLate}`);
      } finally {
        spy.mockRestore();
      }
    });

    it("counts what is still open from earlier", async () => {
      const still = await queries.getStillOpen(admin, NOW);
      expect(still).toMatchObject({ helpRequests: baseline.helpRequests! + 1, overdueFollowUps: baseline.overdueFollowUps! + 1 });
      // Tasks are overdue against the database clock: the 2020 task always, the December 2026 one once that day has passed.
      expect(still.overdueTasks).toBeGreaterThanOrEqual(baseline.overdueTasks + 1);
    });
  });

  describe("calendar links", () => {
    it("makes, keeps, renews and stops a link, and the file holds codes only", async () => {
      const { user, ctx } = await roleStaff("Link owner", ["leads.view", "candidates.view"]);
      expect(await queries.getOwnFeed(ctx, NOW)).toEqual({ state: "none", types: [] });
      expect(await code(service.saveOwnFeed(ctx, { types: ["interview"] }, NOW))).toBe("invalid_types");

      const { url } = await service.saveOwnFeed(ctx, { types: ["passport", "follow_up"] }, NOW);
      expect(url).toMatch(/\/api\/v1\/calendar\/[^/]+\.ics$/);
      expect(await queries.getOwnFeed(ctx, NOW)).toMatchObject({ state: "active", types: ["passport", "follow_up"], url });

      const ics = (await feedOf(url))!;
      expect(ics).toContain(`Follow up lead ${codes.leadLate}`);
      expect(ics).toContain(`Passport expires: CV ${codes.passport}`);
      expect(ics).not.toContain(codes.departed); // travel not chosen
      expect(ics).not.toContain("Ramesh");
      expect(ics).not.toContain("Suresh");
      expect(ics).not.toContain("9876543210");

      // Reads are noted at most once an hour.
      const firstRead = (await feedRow(user.id))!.lastReadAt;
      expect(firstRead?.toISOString()).toBe(NOW.toISOString());
      await feedOf(url, new Date(NOW.getTime() + 30 * 60_000));
      expect((await feedRow(user.id))!.lastReadAt?.toISOString()).toBe(NOW.toISOString());
      await feedOf(url, new Date(NOW.getTime() + 2 * HOUR));
      expect((await feedRow(user.id))!.lastReadAt?.toISOString()).toBe(new Date(NOW.getTime() + 2 * HOUR).toISOString());

      // Changing the kinds keeps the link.
      expect((await service.saveOwnFeed(ctx, { types: ["travel"] }, new Date(NOW.getTime() + DAY))).url).toBe(url);
      expect(await feedOf(url)).toContain(`Departed: CV ${codes.departed}`);

      // A new link ends the old one.
      const renewed = (await service.renewOwnFeed(ctx, new Date(NOW.getTime() + 2 * DAY))).url;
      expect(renewed).not.toBe(url);
      expect(await feedOf(url)).toBeNull();
      expect(await feedOf(renewed, new Date(NOW.getTime() + 2 * DAY))).toContain("BEGIN:VCALENDAR");

      await service.stopOwnFeed(ctx, NOW);
      expect(await feedOf(renewed, new Date(NOW.getTime() + 2 * DAY))).toBeNull();
      expect(await queries.getOwnFeed(ctx, NOW)).toMatchObject({ state: "stopped", stoppedByAdmin: false });
      expect(await code(service.stopOwnFeed(ctx, NOW))).toBe("invalid_state");

      // Saving after a stop makes a new link.
      const again = (await service.saveOwnFeed(ctx, { types: ["passport"] }, new Date(NOW.getTime() + 3 * DAY))).url;
      expect(again).not.toBe(renewed);
      expect(await feedOf(again, new Date(NOW.getTime() + 3 * DAY))).toContain(codes.passport);

      const audits = await db.select({ action: s.auditLogs.action, metadata: s.auditLogs.metadata }).from(s.auditLogs).where(eq(s.auditLogs.actorUserId, user.id)).orderBy(s.auditLogs.id);
      expect(audits.map((a) => a.action)).toEqual([
        "office_calendar.link_saved",
        "office_calendar.link_saved",
        "office_calendar.link_renewed",
        "office_calendar.link_stopped",
        "office_calendar.link_saved",
      ]);
      expect(JSON.stringify(audits)).not.toContain(tokenOf(again).slice(0, 20));
    });

    it("keeps names, employers and meeting links out of the file", async () => {
      const { ctx } = await roleStaff("Interview desk", ["recruitment.assessments", "recruitment.view"]);
      const { url } = await service.saveOwnFeed(ctx, { types: ["interview", "trade_test", "training", "travel"] }, NOW);
      const ics = (await feedOf(url))!;
      expect(ics).toContain(`SUMMARY:Interview ${codes.interview}: Technical round`);
      expect(ics).toContain(`SUMMARY:Trade test ${codes.assessment}: Pipe welder`);
      expect(ics).toContain("SUMMARY:Interview day: Pipe welders for Doha");
      expect(ics).toContain(`SUMMARY:Departed ${codes.mobilisationDeparted} to Qatar`);
      expect(ics).toContain(`SUMMARY:Travel ${codes.mobilisationPlanned} to Qatar`);
      expect(ics).toContain(`UID:booking_slot-${fx.slotEarly}@`);
      // The trade test's interview round is in the file once, as the trade test; cancelled dates are not in it.
      expect(ics).not.toContain(`UID:interview-${fx.interviewLinked}@`);
      expect(ics).not.toContain(`UID:interview-${fx.interviewCancelled}@`);
      expect(ics).not.toContain(`UID:booking_slot-${fx.slotCancelled}@`);
      for (const secret of [EMPLOYER, "Venkata Ramana", "Srinivas", "Naveen", "Prasad", "meet.example.invalid", "QR 501", "Workshop bay"]) {
        expect(ics, secret).not.toContain(secret);
      }
    });

    it("lets an admin with users.security list and stop someone's link", async () => {
      const { user, ctx } = await roleStaff("Stopped by admin", ["candidates.view"]);
      const { url } = await service.saveOwnFeed(ctx, { types: ["passport"] }, NOW);
      const row = (await feedRow(user.id))!;
      const security = staffContext(await staffUser("Security admin"), ["users.security"]);
      const plain = staffContext(await staffUser("No security"), ["candidates.view"]);

      expect((await queries.listActiveFeeds(security, NOW)).map((r) => r.userId)).toContain(user.id);
      expect(await code(queries.listActiveFeeds(plain, NOW))).toBe("forbidden");
      expect(await code(service.stopStaffFeed(plain, { feedId: row.id }, NOW))).toBe("forbidden");
      expect(await code(service.stopStaffFeed(security, { feedId: randomUUID() }, NOW))).toBe("not_found");

      await service.stopStaffFeed(security, { feedId: row.id }, NOW);
      expect(await feedOf(url)).toBeNull();
      expect(await queries.getOwnFeed(ctx, NOW)).toMatchObject({ state: "stopped", stoppedByAdmin: true, stoppedByName: "Security admin" });
      expect((await queries.listActiveFeeds(security, NOW)).map((r) => r.userId)).not.toContain(user.id);
    });

    it("stops answering when the account or its rights change, and after 365 days", async () => {
      const { user, roleId, ctx } = await roleStaff("Changing account", ["leads.view", "candidates.view"]);
      const { url } = await service.saveOwnFeed(ctx, { types: ["passport", "follow_up"] }, NOW);
      expect(await feedOf(url)).toContain(codes.leadLate);

      await db.update(s.users).set({ status: "suspended" }).where(eq(s.users.id, user.id));
      expect(await feedOf(url)).toBeNull();
      await db.update(s.users).set({ status: "active", isStaff: false }).where(eq(s.users.id, user.id));
      expect(await feedOf(url)).toBeNull();
      await db.update(s.users).set({ isStaff: true }).where(eq(s.users.id, user.id));
      expect(await feedOf(url)).not.toBeNull();

      await setSetting(TWO_FACTOR_KEY, true, null);
      try {
        expect(await feedOf(url)).toBeNull();
      } finally {
        await setSetting(TWO_FACTOR_KEY, false, null);
      }

      // Without leads.view the lead dates leave the file at once; the passports stay.
      await db.update(s.roles).set({ permissions: ["candidates.view"] }).where(eq(s.roles.id, roleId));
      const narrowed = (await feedOf(url))!;
      expect(narrowed).not.toContain(codes.leadLate);
      expect(narrowed).toContain(codes.passport);

      const afterCap = new Date(NOW.getTime() + FEED_LINK_DAYS * DAY);
      expect(readFeedToken(tokenOf(url), afterCap)?.pastCap).toBe(true);
      expect(await feedOf(url, afterCap)).toBeNull();
      expect((await queries.getOwnFeed(ctx, afterCap)).state).toBe("expired");
    });

    it("is erased with the account", async () => {
      const { user, ctx } = await roleStaff("Leaving staff", ["candidates.view"]);
      await service.saveOwnFeed(ctx, { types: ["passport"] }, NOW);
      expect(await feedRow(user.id)).toBeDefined();
      const privacyAdmin = staffContext(await staffUser("Privacy admin"), ["privacy.requests"]);
      await eraseAccount(privacyAdmin, { userId: user.id, requestId: randomUUID(), requestCode: `VSG-DSR-T${tag()}` });
      expect(await feedRow(user.id)).toBeUndefined();
    });
  });
});
