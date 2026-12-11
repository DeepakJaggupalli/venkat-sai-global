/**
 * Integration tests for staff tasks and follow-ups against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_staff_tasks
 *   $env:DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5433/vsg_test_staff_tasks'; npx vitest run --project integration src/modules/operations/staff-tasks.integration.test.ts
 * Notifications are asserted as enqueued background jobs. Every switch and setting the tests change is restored.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("staff tasks and follow-ups (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq, inArray, sql } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { ActionError } = await import("@/lib/actions");
  const work = await import("./work");
  const queries = await import("./work-queries");
  const summary = await import("./task-summary");
  const { officeZone, staffZone } = await import("./task-access");
  const { nextOccurrence, quickFollowUpDue } = await import("./task-rules");
  const { addDays, localDate } = await import("@/modules/analytics/range");
  const { utcToZonedLocal } = await import("@/modules/recruitment/timezone");
  const { setSetting } = await import("@/modules/settings");
  const { staffContext } = await import("@/modules/candidates/test-fixtures");

  type FeatureKey = import("@/config/features").FeatureKey;
  type StaffContext = import("@/modules/identity/authz").StaffContext;

  const RUN = randomUUID().slice(0, 6).toUpperCase();
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  let seq = 0;
  const code = (prefix: string) => `VSG-${prefix}-T${RUN}${String(++seq).padStart(3, "0")}`;
  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

  const FLAGS: FeatureKey[] = ["ops.staff_tasks", "ops.staff_tasks_summary"];
  const SETTINGS = ["staff_tasks.remind_minutes_before", "staff_tasks.keep_done_days", "staff_tasks.summary_hour"];
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  const staffIds: string[] = [];

  async function setFlag(key: FeatureKey, on: boolean) {
    await db.insert(s.featureFlags).values({ key, enabled: on, name: key, category: "Recruitment" }).onConflictDoUpdate({ target: s.featureFlags.key, set: { enabled: on } });
  }

  async function staff(...permissions: string[]): Promise<StaffContext> {
    const ctx = await staffContext(...permissions);
    staffIds.push(ctx.user.id);
    return ctx;
  }

  async function expectActionError(promise: Promise<unknown>, pattern: RegExp) {
    const error = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ActionError);
    expect((error as Error).message).toMatch(pattern);
  }

  async function taskRow(id: string) {
    const [row] = await db.select().from(s.tasks).where(eq(s.tasks.id, id));
    return row!;
  }

  async function summaryJobs(userId: string) {
    return db
      .select()
      .from(s.backgroundJobs)
      .where(and(eq(s.backgroundJobs.type, "notifications.dispatch"), sql`${s.backgroundJobs.payload}->>'event' = 'work.daily_summary'`, sql`${s.backgroundJobs.payload}->'recipients'->0->>'userId' = ${userId}`));
  }

  // Records the tests link tasks to.
  let employer: typeof s.organizations.$inferSelect;
  let otherOrg: typeof s.organizations.$inferSelect;
  let requirement: typeof s.requirementRequests.$inferSelect;
  let cv: typeof s.cvSubmissions.$inferSelect;
  let slot: typeof s.bookingSlots.$inferSelect;
  let help: typeof s.helpRequests.$inferSelect;
  let admin: StaffContext;

  beforeAll(async () => {
    savedFlags = await db.select().from(s.featureFlags).where(inArray(s.featureFlags.key, FLAGS));
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, SETTINGS));
    for (const key of FLAGS) await setFlag(key, true);
    await db.insert(s.countries).values({ code: "QA", name: "Qatar", isDestination: true }).onConflictDoNothing();
    [employer] = await db.insert(s.organizations).values({ type: "employer", name: `Gulf Steel ${RUN}`, slug: `gulf-steel-${RUN.toLowerCase()}`, status: "verified" }).returning() as [typeof employer];
    [otherOrg] = await db.insert(s.organizations).values({ type: "employer", name: `Other Co ${RUN}`, slug: `other-co-${RUN.toLowerCase()}`, status: "verified" }).returning() as [typeof otherOrg];
    [requirement] = (await db
      .insert(s.requirementRequests)
      .values({ code: code("REQ"), source: "public_form", title: "20 welders for Doha", contactName: "HR manager", contactPhone: phone(), totalPositions: 20, countryCode: "QA", submittedAt: new Date(), organizationId: employer.id })
      .returning()) as [typeof requirement];
    [cv] = (await db.insert(s.cvSubmissions).values({ code: code("CV"), name: "Test Worker", phone: phone(), tradeLabel: "TIG welder", consentToContact: true }).returning()) as [typeof cv];
    [slot] = (await db
      .insert(s.bookingSlots)
      .values({ code: code("SLT"), kind: "interview", title: "Interview day", trade: "Welder", date: "2026-12-20", startTime: "09:30", venue: "Office", capacity: 10, requirementId: requirement.id })
      .returning()) as [typeof slot];
    [help] = (await db.insert(s.helpRequests).values({ code: code("HLP"), source: "checkin_link", kind: "salary", cvSubmissionId: cv.id, contactPhone: phone() }).returning()) as [typeof help];
    admin = await staff("candidates.view", "candidates.manage", "requirements.view", "orgs.view", "recruitment.assessments", "leads.view");
  });

  afterAll(async () => {
    await db.delete(s.featureFlags).where(inArray(s.featureFlags.key, FLAGS));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, SETTINGS));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    if (staffIds.length) {
      await db.delete(s.tasks).where(inArray(s.tasks.createdByUserId, staffIds));
      await db.delete(s.tasks).where(inArray(s.tasks.assignedToUserId, staffIds));
      await db.delete(s.leads).where(inArray(s.leads.assignedToUserId, staffIds));
    }
    await pool.end();
  });

  // -------------------------------------------------------------------------
  describe("links to records", () => {
    it("links tasks to CVs, booking days and help requests the creator can open", async () => {
      for (const [relatedType, relatedId] of [
        ["cv_submission", cv.id],
        ["booking_slot", slot.id],
        ["help_request", help.id],
      ] as const) {
        const ref = await work.createStaffTask(admin, { title: `On ${relatedType}`, priority: "normal", relatedType, relatedId, recurrence: "none" });
        expect(await taskRow(ref.id)).toMatchObject({ relatedType, relatedId, createdByUserId: admin.user.id });
      }
      const finance = await staff("finance.view");
      await expectActionError(work.createStaffTask(finance, { title: "Peek", priority: "normal", relatedType: "cv_submission", relatedId: cv.id, recurrence: "none" }), /do not have access/);
      await expectActionError(work.createStaffTask(admin, { title: "Ghost", priority: "normal", relatedType: "help_request", relatedId: randomUUID(), recurrence: "none" }), /could not be found/);
    });

    it("takes the organisation from the linked record, never from the form", async () => {
      const onReq = await work.createStaffTask(admin, { title: "Quote", priority: "normal", relatedType: "requirement", relatedId: requirement.id, organizationId: otherOrg.id, recurrence: "none" });
      expect((await taskRow(onReq.id)).organizationId).toBe(employer.id);
      const onOrg = await work.createStaffTask(admin, { title: "Call HR", priority: "normal", relatedType: "organization", relatedId: employer.id, recurrence: "none" });
      expect((await taskRow(onOrg.id)).organizationId).toBe(employer.id);
      const onSlot = await work.createStaffTask(admin, { title: "Send score sheets", priority: "normal", relatedType: "booking_slot", relatedId: slot.id, recurrence: "none" });
      expect((await taskRow(onSlot.id)).organizationId).toBe(employer.id);
      const unlinked = await work.createStaffTask(admin, { title: "Unlinked", priority: "normal", organizationId: otherOrg.id, recurrence: "none" });
      expect((await taskRow(unlinked.id)).organizationId).toBe(otherOrg.id);
    });

    it("lists a record's open tasks, and an organisation's tasks on its other records", async () => {
      const onReq = await work.createStaffTask(admin, { title: `Record ${RUN} requirement`, priority: "normal", relatedType: "requirement", relatedId: requirement.id, recurrence: "none" });
      const onOrg = await work.createStaffTask(admin, { title: `Record ${RUN} organisation`, priority: "normal", relatedType: "organization", relatedId: employer.id, recurrence: "none" });
      const reqIds = (await queries.listRecordTasks(admin, "requirement", requirement.id, 50))!.items.map((t) => t.id);
      expect(reqIds).toContain(onReq.id);
      expect(reqIds).not.toContain(onOrg.id);
      const org = (await queries.listRecordTasks(admin, "organization", employer.id, 50))!;
      expect(org.items.map((t) => t.id)).toEqual(expect.arrayContaining([onReq.id, onOrg.id]));
      expect(org.items.find((t) => t.id === onReq.id)?.relatedLabel).toBe(`Requirement ${requirement.code}`);
      expect(await queries.listRecordTasks(await staff("finance.view"), "organization", employer.id, 50)).toBeNull();
      expect(await queries.recordViewLabel(admin, "cv_submission", cv.id)).toBe(`CV ${cv.code}`);
      expect(await queries.recordViewLabel(admin, "cv_submission", randomUUID())).toBeNull();
    });

    it("makes one-click follow-ups for me at the morning hour", async () => {
      const now = new Date();
      const ref = await work.createQuickFollowUp(admin, { relatedType: "cv_submission", relatedId: cv.id, when: "in_3_days" }, now);
      const row = await taskRow(ref.id);
      expect(row).toMatchObject({ title: `Follow up: CV ${cv.code}`, assignedToUserId: admin.user.id, relatedType: "cv_submission", priority: "normal" });
      expect(row.dueAt?.toISOString()).toBe(quickFollowUpDue("in_3_days", now, officeZone(), 9).toISOString());
      await expectActionError(work.createQuickFollowUp(await staff("finance.view"), { relatedType: "cv_submission", relatedId: cv.id, when: "tomorrow" }), /do not have access/);
    });
  });

  // -------------------------------------------------------------------------
  describe("visibility", () => {
    it("hides other people's tasks unless the viewer can open the record or sees the team", async () => {
      const finance = await staff("finance.view");
      const recruiter = await staff("candidates.view");
      const team = await staff("tasks.team");
      const onCv = await work.createStaffTask(admin, { title: `Hidden ${RUN}`, priority: "normal", relatedType: "cv_submission", relatedId: cv.id, assignedToUserId: admin.user.id, recurrence: "none" });
      const own = await work.createStaffTask(finance, { title: `Own ${RUN}`, priority: "normal", recurrence: "none" });

      expect(await queries.getStaffTask(finance, onCv.id)).toBeNull();
      expect(await queries.getStaffTask(finance, own.id)).not.toBeNull();
      const financeLists = await Promise.all(
        (["today", "upcoming", "done", "created", "team", "record"] as const).map((view) =>
          queries.listStaffTasks(finance, { view, relatedType: "cv_submission", relatedId: cv.id }, { page: 1, pageSize: 100, offset: 0 }),
        ),
      );
      expect(financeLists.flatMap((r) => r.items).map((t) => t.id)).not.toContain(onCv.id);
      await expectActionError(work.setStaffTaskStatus(finance, onCv.id, "done"), /Task not found/);

      expect(await queries.getStaffTask(recruiter, onCv.id)).not.toBeNull();
      await expectActionError(work.setStaffTaskStatus(recruiter, onCv.id, "done"), /Only the person/);
      await expectActionError(work.snoozeStaffTask(recruiter, { id: onCv.id, until: new Date(Date.now() + HOUR) }), /Only the person/);
      await expect(queries.teamTaskLoad(recruiter)).rejects.toBeInstanceOf(ActionError);

      const teamList = await queries.listStaffTasks(team, { view: "team", assigneeId: admin.user.id }, { page: 1, pageSize: 100, offset: 0 });
      expect(teamList.items.map((t) => t.id)).toContain(onCv.id);
      expect((await queries.teamTaskLoad(team)).find((r) => r.userId === admin.user.id)?.open).toBeGreaterThan(0);
      await work.assignStaffTask(team, onCv.id, finance.user.id);
      expect((await taskRow(onCv.id)).assignedToUserId).toBe(finance.user.id);
      // Now assigned to finance, the task is theirs to see.
      expect(await queries.getStaffTask(finance, onCv.id)).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  describe("repeating tasks", () => {
    it("makes exactly one next task when a repeating task is done", async () => {
      const now = new Date();
      const dueAt = new Date(now.getTime() - HOUR);
      const ref = await work.createStaffTask(admin, { title: `Weekly ${RUN}`, priority: "high", dueAt, relatedType: "cv_submission", relatedId: cv.id, assignedToUserId: admin.user.id, recurrence: "weekly" });
      const done = await work.setStaffTaskStatus(admin, ref.id, "done", now);
      const expected = nextOccurrence(dueAt, "weekly", officeZone(), now)!;
      expect(done.nextDueAt?.toISOString()).toBe(expected.toISOString());
      const next = await db.select().from(s.tasks).where(eq(s.tasks.repeatedFromTaskId, ref.id));
      expect(next).toHaveLength(1);
      expect(next[0]).toMatchObject({ title: `Weekly ${RUN}`, priority: "high", status: "todo", relatedType: "cv_submission", relatedId: cv.id, assignedToUserId: admin.user.id, recurrence: "weekly" });
      expect(next[0]!.dueAt?.toISOString()).toBe(expected.toISOString());

      await work.setStaffTaskStatus(admin, ref.id, "todo", now);
      const again = await work.setStaffTaskStatus(admin, ref.id, "done", now);
      expect(again.nextDueAt).toBeNull();
      expect(await db.select().from(s.tasks).where(eq(s.tasks.repeatedFromTaskId, ref.id))).toHaveLength(1);
    });

    it("keeps the rhythm from the first due time after a snooze", async () => {
      const now = new Date();
      const dueAt = new Date(now.getTime() + 2 * HOUR);
      const ref = await work.createStaffTask(admin, { title: `Daily ${RUN}`, priority: "normal", dueAt, assignedToUserId: admin.user.id, recurrence: "daily" });
      await work.snoozeStaffTask(admin, { id: ref.id, until: new Date(now.getTime() + 5 * HOUR) }, now);
      const done = await work.setStaffTaskStatus(admin, ref.id, "done", now);
      expect(done.nextDueAt?.toISOString()).toBe(nextOccurrence(dueAt, "daily", officeZone(), now)!.toISOString());
    });

    it("ends the series when cancelled, and makes none while repeats are switched off", async () => {
      const dueAt = new Date(Date.now() - HOUR);
      const cancelled = await work.createStaffTask(admin, { title: `Cancel ${RUN}`, priority: "normal", dueAt, recurrence: "daily" });
      await work.setStaffTaskStatus(admin, cancelled.id, "cancelled");
      expect(await db.select().from(s.tasks).where(eq(s.tasks.repeatedFromTaskId, cancelled.id))).toHaveLength(0);

      const repeating = await work.createStaffTask(admin, { title: `Off ${RUN}`, priority: "normal", dueAt, recurrence: "monthly" });
      await setFlag("ops.staff_tasks", false);
      try {
        await expectActionError(work.createStaffTask(admin, { title: "Refused", priority: "normal", dueAt, recurrence: "weekly" }), /switched off/);
        await expectActionError(work.updateStaffTask(admin, { id: repeating.id, recurrence: "daily" }), /switched off/);
        expect((await work.setStaffTaskStatus(admin, repeating.id, "done")).nextDueAt).toBeNull();
        expect(await db.select().from(s.tasks).where(eq(s.tasks.repeatedFromTaskId, repeating.id))).toHaveLength(0);
      } finally {
        await setFlag("ops.staff_tasks", true);
      }
    });

    it("refuses a repeat without a due time", async () => {
      const ref = await work.createStaffTask(admin, { title: `No due ${RUN}`, priority: "normal", recurrence: "none" });
      await expectActionError(work.updateStaffTask(admin, { id: ref.id, recurrence: "weekly" }), /needs a due date/);
    });
  });

  // -------------------------------------------------------------------------
  describe("snooze and reminders", () => {
    it("moves the due time, keeps the first due time, counts and re-arms the reminder", async () => {
      const now = new Date();
      const dueAt = new Date(now.getTime() + HOUR);
      const ref = await work.createStaffTask(admin, { title: `Snooze ${RUN}`, priority: "normal", dueAt, assignedToUserId: admin.user.id, recurrence: "none" });
      await db.update(s.tasks).set({ reminderSentAt: now }).where(eq(s.tasks.id, ref.id));
      const first = new Date(now.getTime() + DAY);
      await work.snoozeStaffTask(admin, { id: ref.id, until: first }, now);
      expect(await taskRow(ref.id)).toMatchObject({ dueAt: first, firstDueAt: dueAt, snoozeCount: 1, reminderSentAt: null });
      const second = new Date(now.getTime() + 2 * DAY);
      await work.snoozeStaffTask(admin, { id: ref.id, until: second }, now);
      expect(await taskRow(ref.id)).toMatchObject({ dueAt: second, snoozeCount: 2 });
      expect((await taskRow(ref.id)).firstDueAt?.getTime()).toBe(dueAt.getTime());
      const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, "task.snoozed"), eq(s.auditLogs.entityId, ref.id)));
      expect(audits).toHaveLength(2);
      await expectActionError(work.snoozeStaffTask(admin, { id: ref.id, until: new Date(now.getTime() - HOUR) }, now), /in the future/);
      await expectActionError(work.snoozeStaffTask(admin, { id: ref.id, until: new Date(now.getTime() + 91 * DAY) }, now), /in the future/);
      // A new due time typed in the form restarts the rhythm.
      await work.updateStaffTask(admin, { id: ref.id, dueAt: new Date(now.getTime() + 3 * DAY) });
      expect((await taskRow(ref.id)).firstDueAt).toBeNull();
      await work.setStaffTaskStatus(admin, ref.id, "done");
      await expectActionError(work.snoozeStaffTask(admin, { id: ref.id, until: new Date(now.getTime() + HOUR) }, now), /Only open tasks/);
    });

    it("works a preset out when it is picked, in the person's zone at the morning hour", async () => {
      await setSetting("staff_tasks.summary_hour", 10, null);
      const loaded = new Date();
      const ref = await work.createStaffTask(admin, { title: `Preset ${RUN}`, priority: "normal", dueAt: new Date(loaded.getTime() + HOUR), assignedToUserId: admin.user.id, recurrence: "none" });
      // Picked 45 minutes after the page was loaded: one hour from the click.
      const clicked = new Date(loaded.getTime() + 45 * 60_000);
      const hour = await work.snoozeStaffTask(admin, { id: ref.id, preset: "hour" }, clicked);
      expect(hour.until.getTime()).toBe(clicked.getTime() + HOUR);
      expect((await taskRow(ref.id)).dueAt?.getTime()).toBe(clicked.getTime() + HOUR);
      const zone = staffZone(admin);
      const tomorrow = await work.snoozeStaffTask(admin, { id: ref.id, preset: "tomorrow" }, clicked);
      expect(utcToZonedLocal(tomorrow.until, zone)).toBe(`${addDays(localDate(clicked, zone), 1)}T10:00`);
      expect(await taskRow(ref.id)).toMatchObject({ dueAt: tomorrow.until, snoozeCount: 2 });
      await setSetting("staff_tasks.summary_hour", 9, null);
    });

    it("reminds the assignee within the lead time set in Settings, once per due time", async () => {
      await setSetting("staff_tasks.remind_minutes_before", 120, null);
      const now = new Date();
      const assignee = await staff("support.view");
      const soon = await work.createStaffTask(admin, { title: `Remind soon ${RUN}`, priority: "normal", dueAt: new Date(now.getTime() + 90 * 60_000), assignedToUserId: assignee.user.id, recurrence: "none" });
      const later = await work.createStaffTask(admin, { title: `Remind later ${RUN}`, priority: "normal", dueAt: new Date(now.getTime() + 150 * 60_000), assignedToUserId: assignee.user.id, recurrence: "none" });
      await work.runOperationsReminders(now);
      await work.runOperationsReminders(now);
      expect((await taskRow(soon.id)).reminderSentAt).not.toBeNull();
      expect((await taskRow(later.id)).reminderSentAt).toBeNull();
      const reminders = await db
        .select()
        .from(s.backgroundJobs)
        .where(and(sql`${s.backgroundJobs.payload}->>'event' = 'work.reminder'`, sql`${s.backgroundJobs.payload}->>'link' = ${`/admin/tasks?task=${soon.id}`}`));
      expect(reminders).toHaveLength(1);
      await setSetting("staff_tasks.remind_minutes_before", 60, null);
    });
  });

  // -------------------------------------------------------------------------
  describe("morning summary", () => {
    // Monday 14 December 2026: 08:30 and 09:30 India time.
    const before = new Date("2026-12-14T03:00:00Z");
    const atHour = new Date("2026-12-14T04:00:00Z");

    it("sends counts once a day in the person's zone, only when there is something to do", async () => {
      await setSetting("staff_tasks.summary_hour", 9, null);
      const person = await staff("leads.view");
      await db.update(s.users).set({ timezone: "Asia/Kolkata" }).where(eq(s.users.id, person.user.id));
      const idle = await staff("leads.view");
      await db.update(s.users).set({ timezone: "Asia/Kolkata" }).where(eq(s.users.id, idle.user.id));
      const base = { createdByUserId: person.user.id, assignedToUserId: person.user.id };
      await db.insert(s.tasks).values([
        { ...base, title: "Overdue", dueAt: new Date("2026-12-14T02:00:00Z") },
        { ...base, title: "Later today", dueAt: new Date("2026-12-14T10:00:00Z") },
        { ...base, title: "Tomorrow", dueAt: new Date("2026-12-15T05:00:00Z") },
        { ...base, title: "Finished", status: "done", completedAt: atHour, dueAt: new Date("2026-12-13T05:00:00Z") },
      ]);
      const lead = { type: "employer", source: "whatsapp", name: "Lead", assignedToUserId: person.user.id } as const;
      await db.insert(s.leads).values([
        { ...lead, code: code("LEAD"), phone: phone(), nextFollowUpAt: new Date("2026-12-14T12:00:00Z") },
        // Missed a week ago: still counted ("due today or overdue"). Tomorrow's is not.
        { ...lead, code: code("LEAD"), phone: phone(), nextFollowUpAt: new Date("2026-12-07T06:00:00Z") },
        { ...lead, code: code("LEAD"), phone: phone(), nextFollowUpAt: new Date("2026-12-15T06:00:00Z") },
      ]);

      await summary.runTaskMorningSummary(before);
      expect(await summaryJobs(person.user.id)).toHaveLength(0);

      await summary.runTaskMorningSummary(atHour);
      await summary.runTaskMorningSummary(new Date(atHour.getTime() + HOUR));
      const jobs = await summaryJobs(person.user.id);
      expect(jobs).toHaveLength(1);
      const payload = jobs[0]!.payload as { data: Record<string, unknown>; link: string };
      expect(payload.data).toEqual({ total: 4, overdue: 1, dueToday: 1, followUps: 2 });
      expect(payload.link).toBe("/admin/tasks");
      expect(JSON.stringify(payload)).not.toMatch(/Overdue|Later today|Lead/);
      expect(await summaryJobs(idle.user.id)).toHaveLength(0);
    });

    it("does nothing while either switch is off", async () => {
      const person = await staff("leads.view");
      await db.insert(s.tasks).values({ title: "Overdue", createdByUserId: person.user.id, assignedToUserId: person.user.id, dueAt: new Date("2026-12-13T02:00:00Z") });
      for (const key of FLAGS) {
        await setFlag(key, false);
        try {
          expect(await summary.runTaskMorningSummary(new Date("2026-12-15T04:00:00Z"))).toMatchObject({ sent: 0, skipped: "switched_off" });
        } finally {
          await setFlag(key, true);
        }
      }
      expect(await summaryJobs(person.user.id)).toHaveLength(0);
    });
  });

  // -------------------------------------------------------------------------
  describe("cleanup and stats", () => {
    it("deletes old finished and cancelled tasks with their notes, and keeps open and recent ones", async () => {
      await setSetting("staff_tasks.keep_done_days", 365, null);
      const now = new Date();
      const old = new Date(now.getTime() - 400 * DAY);
      const recent = new Date(now.getTime() - 10 * DAY);
      const owner = admin.user.id;
      const [oldDone, oldCancelled, recentDone, oldOpen] = await db
        .insert(s.tasks)
        .values([
          { title: "Old done", status: "done", completedAt: old, createdByUserId: owner, createdAt: old, updatedAt: old },
          { title: "Old cancelled", status: "cancelled", createdByUserId: owner, createdAt: old, updatedAt: old },
          { title: "Recent done", status: "done", completedAt: recent, createdByUserId: owner, createdAt: old, updatedAt: recent },
          { title: "Old open", status: "todo", createdByUserId: owner, createdAt: old, updatedAt: old },
        ])
        .returning({ id: s.tasks.id });
      const [note] = await db.insert(s.internalNotes).values({ entityType: "task", entityId: oldDone!.id, authorUserId: owner, body: "Called twice", visibility: "staff" }).returning();
      const result = await summary.runTaskCleanup(now);
      expect(result.done).toBeGreaterThanOrEqual(1);
      expect(result.cancelled).toBeGreaterThanOrEqual(1);
      const left = (await db.select({ id: s.tasks.id }).from(s.tasks).where(inArray(s.tasks.id, [oldDone!.id, oldCancelled!.id, recentDone!.id, oldOpen!.id]))).map((r) => r.id);
      expect(left.sort()).toEqual([recentDone!.id, oldOpen!.id].sort());
      expect(await db.select().from(s.internalNotes).where(eq(s.internalNotes.id, note!.id))).toHaveLength(0);
      const [audit] = await db.select().from(s.auditLogs).where(eq(s.auditLogs.action, "task.cleanup")).limit(1);
      expect(audit?.metadata).toMatchObject({ done: result.done, cancelled: result.cancelled });
    });

    it("counts tasks for the owner's weekly report without titles", async () => {
      const person = await staff("leads.view");
      const now = new Date();
      const base = { createdByUserId: admin.user.id, assignedToUserId: person.user.id };
      await db.insert(s.tasks).values([
        { ...base, title: "One", status: "done", completedAt: now },
        { ...base, title: "Two", dueAt: new Date(now.getTime() - HOUR) },
      ]);
      const stats = await queries.staffTaskStats({ from: new Date(now.getTime() - HOUR), to: new Date(now.getTime() + HOUR) }, now);
      expect(stats.byAssignee.find((r) => r.userId === person.user.id)).toEqual({ userId: person.user.id, created: 2, completed: 1, openOverdue: 1 });
      expect(stats.created).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(stats)).not.toMatch(/One|Two/);
    });
  });
});
