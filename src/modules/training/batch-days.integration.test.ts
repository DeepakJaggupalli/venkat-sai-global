/**
 * Training batches and attendance against PostgreSQL (isolated test database only):
 *   node scripts/test-db.mjs vsg_test_batch_attendance
 *   $env:DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5433/vsg_test_batch_attendance'; npx vitest run src/modules/training/batch-days.integration.test.ts
 */
import { randomUUID } from "node:crypto";

import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

describe.skipIf(!enabled)("training batches and attendance", async () => {
  if (!enabled) return;
  const { eq, inArray } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const { batches, enrolments } = await import("@/db/schema");
  const fx = await import("@/modules/organizations/testing");
  const courseService = await import("./courses");
  const batchService = await import("./batches");
  const { getCandidateActor } = await import("./candidate");
  const { addDays, todayInZone } = await import("./rules");
  const { isoWeekday, ISO_WEEKDAYS } = await import("./timetable");
  const days = await import("./batch-days");
  const learners = await import("./batch-learners");
  const tradeTests = await import("./batch-trade-tests");
  const certificates = await import("./attendance-certificates");
  const { buildAttendanceSheet } = await import("./attendance-sheet");
  const { runBatchReminders } = await import("./tasks");

  const TZ = "Asia/Kolkata";
  const now = new Date();
  const today = todayInZone(TZ, now);
  const offDay = addDays(today, -3);
  const classDays = ISO_WEEKDAYS.filter((d) => d !== isoWeekday(offDay));
  let staff: ReturnType<typeof fx.staffContext>;
  let viewer: ReturnType<typeof fx.staffContext>;
  let assessor: ReturnType<typeof fx.staffContext>;

  beforeAll(async () => {
    await fx.seedReferenceData();
    staff = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Batch Lead" }), ["training.view", "training.manage", "training.certificates", "recruitment.assessments", "recruitment.view", "candidates.view"]);
    viewer = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Batch Viewer" }), ["training.view"]);
    assessor = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Batch Assessor" }), ["recruitment.assessments", "recruitment.view", "candidates.view"]);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function learner(name: string) {
    const { user } = await fx.createCandidate(await fx.createUser({ displayName: name }));
    return (await getCandidateActor(user.id))!;
  }

  it("runs a batch from timetable to certificates of attendance", async () => {
    const tag = randomUUID().slice(0, 6);
    const course = await courseService.createCourse(staff, {
      title: `6G pipe welding ${tag}`,
      summary: "Pipe welding in all positions.",
      category: "welding",
      mode: "in_person",
      durationHours: 120,
      feeType: "free",
      certificationType: "venkat_sai_assessment",
      skillIds: [],
      outcomes: [],
      languageCodes: [],
    });
    await courseService.addCourseModule(staff, course.id, { title: "Root pass", materialFileIds: [] });
    await courseService.submitCourseForPublication(staff, course.id);
    const batch = await batchService.createBatch(staff, course.id, { title: `December ${tag}`, mode: "in_person", startsOn: addDays(today, -10), endsOn: addDays(today, 20), timezone: TZ });
    await batchService.openBatch(staff, batch.id);

    // Timetable: only staff with training.manage, trade slugs from the list, no day ticked = null.
    await expect(days.saveBatchTimetable(viewer, { batchId: batch.id, trade: null, tradeSlug: null, classDays: null, classStartTime: null, classEndTime: null })).rejects.toMatchObject({ code: "forbidden" });
    await expect(days.saveBatchTimetable(staff, { batchId: batch.id, trade: "Pipe welder", tradeSlug: "no-such-trade", classDays: null, classStartTime: null, classEndTime: null })).rejects.toMatchObject({ code: "validation" });
    const timetabled = await days.saveBatchTimetable(staff, { batchId: batch.id, trade: "Pipe welder", tradeSlug: "welder", classDays, classStartTime: "09:00", classEndTime: "13:00" });
    expect(timetabled).toMatchObject({ trade: "Pipe welder", tradeSlug: "welder", classDays, classStartTime: "09:00", classEndTime: "13:00" });

    // Enrol from People Portal profiles; a second try reports the trainee instead of failing the batch.
    const a = await learner(`Ravi ${tag}`);
    const b = await learner(`Sita ${tag}`);
    expect(await learners.enrolCandidatesByStaff(staff, batch.id, [a.candidateId, b.candidateId])).toEqual({ enrolled: 2, failed: [] });
    const again = await learners.enrolCandidatesByStaff(staff, batch.id, [a.candidateId]);
    expect(again.enrolled).toBe(0);
    expect(again.failed).toHaveLength(1);
    const search = await learners.listEnrolSuggestions(staff, batch.id, `Ravi ${tag}`);
    expect(search.results.some((r) => r.candidateId === a.candidateId && r.enrolmentStatus === "confirmed")).toBe(true);
    expect(JSON.stringify(search)).not.toMatch(/\+91\d{10}/);

    // Planned/open batches: register readable, saved only once running.
    await batchService.startBatch(staff, batch.id);
    const reg = await days.getDayRegister(staff, batch.id, undefined, now);
    expect(reg).toMatchObject({ date: today, writable: true, hasTimetable: true });
    expect(reg.learners.map((l) => l.candidateId).sort()).toEqual([a.candidateId, b.candidateId].sort());
    const ea = reg.learners.find((l) => l.candidateId === a.candidateId)!.enrolmentId;
    const eb = reg.learners.find((l) => l.candidateId === b.candidateId)!.enrolmentId;
    // Both joined when the batch started (the register lists a trainee from the day their place was confirmed).
    await db.update(enrolments).set({ confirmedAt: new Date(now.getTime() - 10 * 86_400_000) }).where(inArray(enrolments.id, [ea, eb]));
    expect((await days.getDayRegister(staff, batch.id, offDay, now)).isClassDay).toBe(false);
    expect((await days.getDayRegister(staff, batch.id, addDays(today, 1), now)).writable).toBe(false);

    // Yesterday has no register yet: the reminder task finds the gap.
    const yesterday = addDays(today, -1);
    expect((await days.listAttendanceGaps(now)).some((g) => g.batchId === batch.id && g.date === yesterday)).toBe(true);
    expect((await runBatchReminders(now)).attendanceGaps).toBeGreaterThanOrEqual(1);

    // Save two days; saving the same day again updates the one session.
    await expect(days.recordDayAttendance(staff, { batchId: batch.id, sessionDate: addDays(today, 1), records: [{ enrolmentId: ea, status: "present" }] }, now)).rejects.toMatchObject({ code: "validation" });
    await expect(days.recordDayAttendance(viewer, { batchId: batch.id, sessionDate: today, records: [{ enrolmentId: ea, status: "present" }] }, now)).rejects.toMatchObject({ code: "forbidden" });
    // A partial register is refused: an unmarked trainee would drop out of their own attendance figure.
    await expect(days.recordDayAttendance(staff, { batchId: batch.id, sessionDate: yesterday, records: [{ enrolmentId: ea, status: "present" }] }, now)).rejects.toMatchObject({ code: "validation" });
    const first = await days.recordDayAttendance(staff, { batchId: batch.id, sessionDate: yesterday, topic: "Root pass", records: [{ enrolmentId: ea, status: "present" }, { enrolmentId: eb, status: "absent" }] }, now);
    expect(first).toMatchObject({ saved: 2, created: true });
    const second = await days.recordDayAttendance(staff, { batchId: batch.id, sessionDate: yesterday, records: [{ enrolmentId: ea, status: "present" }, { enrolmentId: eb, status: "late" }] }, now);
    expect(second).toMatchObject({ created: false, sessionId: first.sessionId });
    await days.recordDayAttendance(staff, { batchId: batch.id, sessionDate: today, records: [{ enrolmentId: ea, status: "present" }, { enrolmentId: eb, status: "excused" }] }, now);
    expect((await days.listAttendanceGaps(now)).some((g) => g.batchId === batch.id)).toBe(false);

    const summary = await days.getRegisterSummary(viewer, batch.id);
    expect(summary.days).toBe(2);
    expect(summary.rows.find((r) => r.enrolmentId === ea)!.summary).toMatchObject({ attended: 2, counted: 2, percent: 100 });
    expect(summary.rows.find((r) => r.enrolmentId === eb)!.summary).toMatchObject({ attended: 1, excused: 1, counted: 1, percent: 100 });
    const todayRow = (await days.listTodayAttendance(viewer, now)).find((i) => i.batch.id === batch.id);
    expect(todayRow).toMatchObject({ trainees: 2, marked: 2 });

    // A late joiner is on the register from the day they joined, never for an earlier class.
    const c = await learner(`Anil ${tag}`);
    expect(await learners.enrolCandidatesByStaff(staff, batch.id, [c.candidateId])).toMatchObject({ enrolled: 1 });
    expect((await days.getDayRegister(staff, batch.id, yesterday, now)).learners.map((l) => l.enrolmentId).sort()).toEqual([ea, eb].sort());
    const ec = (await days.getDayRegister(staff, batch.id, today, now)).learners.find((l) => l.candidateId === c.candidateId)!.enrolmentId;
    await expect(
      days.recordDayAttendance(staff, { batchId: batch.id, sessionDate: yesterday, records: [{ enrolmentId: ea, status: "present" }, { enrolmentId: eb, status: "late" }, { enrolmentId: ec, status: "present" }] }, now),
    ).rejects.toMatchObject({ code: "validation" });
    await days.recordDayAttendance(staff, { batchId: batch.id, sessionDate: today, records: [{ enrolmentId: ea, status: "present" }, { enrolmentId: eb, status: "excused" }, { enrolmentId: ec, status: "present" }] }, now);
    await db.update(enrolments).set({ status: "dropped" }).where(eq(enrolments.id, ec));

    // Attendance sheet PDF: names and marks, filename by batch code.
    const sheet = await buildAttendanceSheet(viewer, batch.id, { blank: false }, now);
    expect(sheet.filename).toMatch(new RegExp(`^${batch.code}-attendance-\\d{4}-\\d{2}-\\d{2}-to-\\d{4}-\\d{2}-\\d{2}\\.pdf$`));
    expect((await PDFDocument.load(sheet.bytes)).getPageCount()).toBeGreaterThanOrEqual(1);

    // Final trade test for the batch: scheduled per trainee, results published, enrolment result follows.
    const scheduled = await tradeTests.scheduleBatchTradeTests(staff, { batchId: batch.id, enrolmentIds: [ea, eb], location: "Autonagar workshop", scheduledAt: new Date(now.getTime() + 2 * 86_400_000) });
    expect(scheduled).toMatchObject({ scheduled: 2, failed: [] });
    const repeat = await tradeTests.scheduleBatchTradeTests(staff, { batchId: batch.id, enrolmentIds: [ea], location: "Autonagar workshop", scheduledAt: new Date(now.getTime() + 3 * 86_400_000) });
    expect(repeat).toMatchObject({ scheduled: 0 });
    expect(repeat.skipped).toHaveLength(1);
    const listed = await tradeTests.listBatchTradeTests(staff, batch.id);
    const testOf = (id: string) => listed.rows.find((r) => r.enrolmentId === id)!.test!.id;
    // An assessor without training.manage publishes: the course results stay due until a training manager saves.
    const results = await tradeTests.recordBatchTradeTestResults(
      assessor,
      {
        batchId: batch.id,
        publish: true,
        results: [
          { assessmentId: testOf(ea), result: "pass", score: 42, maxScore: 50 },
          { assessmentId: testOf(eb), result: "fail", score: 20, maxScore: 50 },
        ],
      },
      now,
    );
    expect(results).toMatchObject({ saved: 2, published: 2, resultsUpdated: 0, failed: [] });
    const due = await tradeTests.listBatchTradeTests(staff, batch.id);
    expect(Object.fromEntries(due.rows.filter((r) => r.test).map((r) => [r.enrolmentId, r.courseResultDue]))).toEqual({ [ea]: "passed", [eb]: "failed" });
    const applied = await tradeTests.recordBatchTradeTestResults(staff, { batchId: batch.id, publish: false, results: [{ assessmentId: testOf(ea), result: "" }, { assessmentId: testOf(eb), result: "" }] }, now);
    expect(applied).toMatchObject({ saved: 0, resultsUpdated: 2, failed: [] });
    expect((await tradeTests.listBatchTradeTests(staff, batch.id)).rows.every((r) => r.courseResultDue === null)).toBe(true);
    const [ra] = await db.select().from(enrolments).where(eq(enrolments.id, ea));
    const [rb] = await db.select().from(enrolments).where(eq(enrolments.id, eb));
    expect([ra!.resultStatus, rb!.resultStatus]).toEqual(["passed", "failed"]);
    const retest = await tradeTests.scheduleBatchTradeTests(staff, { batchId: batch.id, enrolmentIds: [ea, eb], location: "Autonagar workshop", scheduledAt: new Date(now.getTime() + 9 * 86_400_000) });
    expect(retest).toMatchObject({ scheduled: 1 });
    expect(retest.skipped).toHaveLength(1);

    // The trainee sees their own days and published result only.
    const view = await days.getTraineeBatchView(a.candidateId, ea);
    expect(view).toMatchObject({ batch: { trade: "Pipe welder" }, summary: { attended: 2, counted: 2 } });
    expect(view!.days).toHaveLength(2);
    expect(await days.getTraineeBatchView(b.candidateId, ea)).toBeNull();

    // Certificates of attendance: only once the batch or enrolment has completed, never twice.
    const early = await certificates.makeAttendanceCertificates(staff, { batchId: batch.id, enrolmentIds: [ea], approveNow: false });
    expect(early).toMatchObject({ made: 0 });
    expect(early.notEligible).toHaveLength(1);
    await batchService.completeBatch(staff, batch.id);
    const made = await certificates.makeAttendanceCertificates(staff, { batchId: batch.id, enrolmentIds: [ea, eb], approveNow: true });
    expect(made).toMatchObject({ made: 2, approved: 2, notEligible: [] });
    expect(await certificates.makeAttendanceCertificates(staff, { batchId: batch.id, enrolmentIds: [ea], approveNow: false })).toMatchObject({ made: 0, skipped: 1 });
    const { rows } = await certificates.listAttendanceCertificateRows(staff, batch.id);
    expect(rows.find((r) => r.enrolmentId === ea)!.sentence).toBe("2 of 2 class days (100%)");
    expect((await days.getTraineeBatchView(a.candidateId, ea))!.certificate).toMatchObject({ status: "approved" });
    const printed = await certificates.renderBatchAttendanceCertificates(staff, batch.id);
    expect(printed!.count).toBe(2);
    expect((await PDFDocument.load(printed!.bytes)).getPageCount()).toBe(2);

    // The batch itself ends completed.
    expect((await db.select().from(batches).where(eq(batches.id, batch.id)))[0]!.status).toBe("completed");
  });
});
