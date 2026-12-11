/**
 * Integration tests for employer interviewer score sheets (staff service, the private link, the Employer Portal,
 * applying decisions and retention) against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_interview_scores
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_interview_scores npx vitest run --project integration src/modules/interview-scores
 *   node scripts/test-db.mjs vsg_test_interview_scores --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Interview score sheets (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const fx = await import("@/modules/organizations/testing");
  const { venueNow } = await import("@/modules/bookings/rules");
  const service = await import("./service");
  const queries = await import("./queries");
  const pub = await import("./public");
  const { addDays, linkExpiry, applyState } = await import("./rules");
  const { employerPeople, loadSheetView } = await import("./view");
  const { linkScoreFormSchema, portalScoreFormSchema, staffScoreFormSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;

  const FEATURES = ["ops.interview_scores", "ops.interview_days"] as const;
  const TRADE = { key: "trade_skill", label: "Trade skill" };
  const SAFETY = { key: "safety", label: "Safety" };
  const CUSTOM = { key: "custom_1", label: "Reads drawings" };
  const today = () => venueNow().date;

  let assessor: StaffContext;
  let assessorNoCv: StaffContext;
  let owner: StaffContext;

  beforeAll(async () => {
    await fx.seedReferenceData();
    for (const key of FEATURES) await setFeatureFlag(key, true, null);
    await setSetting("interview_scores.link_days_after", 3, null);
    await setSetting("interview_scores.keep_months", 24, null);
    assessor = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Interview assessor" }), ["recruitment.assessments", "candidates.view", "candidates.manage"]);
    assessorNoCv = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Desk assessor" }), ["recruitment.assessments"]);
    owner = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Requirement owner" }), ["requirements.view", "requirements.manage"]);
  });

  afterAll(async () => {
    for (const key of FEATURES) await setFeatureFlag(key, true, null);
    await setSetting("interview_scores.link_days_after", 3, null);
    await setSetting("interview_scores.keep_months", 24, null);
    await pool.end();
  });

  // ---------------------------------------------------------------- fixtures
  const unique = () => randomUUID().slice(0, 8).toUpperCase();
  const digits = () => String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  const phone = () => `+9197${digits()}`;
  const meta = () => ({ ipHash: `ip-${randomUUID()}` });

  async function makeOrg() {
    const [org] = await db
      .insert(s.organizations)
      .values({ type: "employer", name: `Scores Contracting ${unique()}`, slug: `scores-${randomUUID().slice(0, 12)}`, status: "verified", countryCode: "SA" })
      .returning({ id: s.organizations.id });
    return org!.id;
  }

  async function makeMember(organizationId: string) {
    const user = await fx.createUser({ displayName: `Panel member ${unique()}` });
    await db.insert(s.organizationMembers).values({ organizationId, userId: user.id, roleId: await fx.templateRoleId("employer", "owner"), status: "active" });
    return fx.memberContext<"employer">(user, organizationId);
  }

  async function makeRequirement(organizationId: string | null) {
    const code = `VSG-REQ-I${unique()}`;
    const [row] = await db
      .insert(s.requirementRequests)
      .values({ code, source: "staff_entry", title: "Pipe welders", contactName: "HR manager", contactPhone: "+971500000000", totalPositions: 10, status: "approved", countryCode: "SA", organizationId, assignedToUserId: owner.user.id, submittedAt: new Date() })
      .returning({ id: s.requirementRequests.id });
    return { id: row!.id, code };
  }

  async function makeSlot(opts: { date?: string; requirementId?: string | null; kind?: "interview" | "trade_test" } = {}) {
    const [row] = await db
      .insert(s.bookingSlots)
      .values({
        code: `VSG-SLT-I${unique()}`,
        kind: opts.kind ?? "interview",
        title: "Pipe welder interviews",
        trade: "Pipe welder",
        date: opts.date ?? today(),
        startTime: "09:30",
        venue: "Autonagar office",
        capacity: 50,
        employerName: "Sample employer",
        requirementId: opts.requirementId ?? null,
        createdByUserId: assessor.user.id,
      })
      .returning({ id: s.bookingSlots.id, code: s.bookingSlots.code });
    return row!;
  }

  async function makeBooking(slotId: string, values: Partial<typeof s.slotBookings.$inferInsert> = {}) {
    const [row] = await db
      .insert(s.slotBookings)
      .values({ code: `VSG-BKG-I${unique()}`, slotId, name: `Ravi Kumar ${unique()}`, phone: phone(), trade: "Pipe welder", consentToContact: true, ...values })
      .returning({ id: s.slotBookings.id, name: s.slotBookings.name, phone: s.slotBookings.phone });
    return row!;
  }

  async function sheetFor(slotId: string) {
    const [row] = await db.select().from(s.interviewScoreSheets).where(eq(s.interviewScoreSheets.slotId, slotId)).limit(1);
    return row!;
  }

  async function rows(sheetId: string) {
    return db.select().from(s.interviewScores).where(eq(s.interviewScores.sheetId, sheetId)).orderBy(s.interviewScores.number);
  }

  async function auditRows(action: string, entityId: string) {
    return db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, action), eq(s.auditLogs.entityId, entityId)));
  }

  const tokenOf = (url: string) => decodeURIComponent(url.split("/interview-scores/")[1]!);

  /** A shared sheet for a fresh interview day of a fresh requirement, with `count` individual bookings. */
  async function sharedDay(count = 2, opts: { date?: string; organizationId?: string | null } = {}) {
    const organizationId = opts.organizationId === undefined ? await makeOrg() : opts.organizationId;
    const req = await makeRequirement(organizationId);
    const slot = await makeSlot({ date: opts.date, requirementId: req.id });
    const people = [];
    for (let i = 0; i < count; i++) people.push(await makeBooking(slot.id));
    await service.saveCriteria(assessor, { slotId: slot.id, criteria: [TRADE, SAFETY] });
    const link = await service.shareSheet(assessor, slot.id);
    return { req, slot, people, organizationId, sheetId: link.sheetId, token: tokenOf(link.url) };
  }

  const linkInput = (token: string, values: Record<string, unknown>) => linkScoreFormSchema.parse({ token, interviewerName: "A. Rahman", ...values });

  // ---------------------------------------------------------------- tests
  it("sets up and shares a sheet with rows for individual bookings only, and adds later bookings on open", async () => {
    const req = await makeRequirement(await makeOrg());
    const slot = await makeSlot({ requirementId: req.id });
    const a = await makeBooking(slot.id);
    await makeBooking(slot.id, { name: "Agency contact", organizationName: "Gulf Travels", seats: 3 });
    await makeBooking(slot.id, { status: "cancelled" });
    const d = await makeBooking(slot.id);

    const created = await service.saveCriteria(assessor, { slotId: slot.id, criteria: [TRADE, SAFETY, CUSTOM] });
    expect(created.created).toBe(true);
    const sheet = await sheetFor(slot.id);
    expect(sheet).toMatchObject({ status: "draft", linkVersion: 0, lastNumber: 2, criteria: [TRADE, SAFETY, CUSTOM] });
    expect((await rows(sheet.id)).map((r) => [r.slotBookingId, r.number])).toEqual([
      [a.id, 1],
      [d.id, 2],
    ]);
    expect(await auditRows("interview_score_sheet.criteria_saved", sheet.id)).toHaveLength(1);

    // A draft link does not exist yet; a trade test day cannot have a sheet.
    const tradeTest = await makeSlot({ kind: "trade_test" });
    await expect(service.saveCriteria(assessor, { slotId: tradeTest.id, criteria: [TRADE] })).rejects.toMatchObject({ code: "not_found" });

    const link = await service.shareSheet(assessor, slot.id);
    expect(link.url).toContain("/interview-scores/");
    const shared = await sheetFor(slot.id);
    expect(shared).toMatchObject({ status: "shared", linkVersion: 1, sharedByUserId: assessor.user.id });
    expect(shared.expiresAt?.toISOString()).toBe(linkExpiry(today(), 3).toISOString());
    const [sharedAudit] = await auditRows("interview_score_sheet.shared", sheet.id);
    expect(JSON.stringify(sharedAudit?.metadata)).not.toContain(tokenOf(link.url));

    // Copy link gives the same URL every time.
    expect((await service.currentLink(assessor, sheet.id)).url).toBe(link.url);

    const token = tokenOf(link.url);
    const opened = await pub.resolveSheetLink(token);
    expect(opened.kind).toBe("open");
    if (opened.kind !== "open") return;
    expect(employerPeople(opened.view).map((p) => p.number)).toEqual([1, 2]);
    expect(JSON.stringify(employerPeople(opened.view))).not.toMatch(/\+9197|Gulf Travels/);

    // A walk-in added at the desk appears with the next number when the employer opens the page.
    const e = await makeBooking(slot.id, { source: "staff" });
    const reopened = await pub.resolveSheetLink(token);
    if (reopened.kind !== "open") throw new Error("link should be open");
    expect(employerPeople(reopened.view).find((p) => p.name === e.name)?.number).toBe(3);

    // A cancelled booking keeps its row (and number) but leaves the employer's list.
    await db.update(s.slotBookings).set({ status: "cancelled", statusChangedAt: new Date() }).where(eq(s.slotBookings.id, a.id));
    const after = await loadSheetView({ sheetId: sheet.id });
    expect(after!.people.find((p) => p.number === 1)?.hidden).toBe("cancelled");
    expect(employerPeople(after!).map((p) => p.number)).toEqual([2, 3]);

    // Opens are counted once per IP hash per 30 minutes, with a data-access row per person shown.
    const ipMeta = meta();
    expect(await pub.recordSheetOpen(after!, { kind: "link", ...ipMeta })).toBe(true);
    expect(await pub.recordSheetOpen(after!, { kind: "link", ...ipMeta })).toBe(false);
    const logs = await db.select().from(s.dataAccessLogs).where(eq(s.dataAccessLogs.subjectId, d.id));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ subjectType: "slot_booking", accessType: "view", actorUserId: null });
    expect((await sheetFor(slot.id)).lastOpenedAt).not.toBeNull();
  });

  it("hides people under 18 from the employer by the interview-day pack's rule", async () => {
    const day = await sharedDay(1);
    const child = await fx.createUser({ displayName: "Young person" });
    await db.insert(s.candidateProfiles).values({ userId: child.id, legalName: "Kiran Teja", dateOfBirth: addDays(today(), -365 * 16) });
    await makeBooking(day.slot.id, { name: "Kiran Teja", userId: child.id });
    const opened = await pub.resolveSheetLink(day.token);
    if (opened.kind !== "open") throw new Error("link should be open");
    expect(opened.view.people.find((p) => p.name === "Kiran Teja")?.hidden).toBe("minor");
    expect(employerPeople(opened.view).map((p) => p.name)).not.toContain("Kiran Teja");
    const number = opened.view.people.find((p) => p.name === "Kiran Teja")!.number;
    await expect(pub.saveLinkScore(linkInput(day.token, { number: String(number), score_trade_skill: "4" }), meta())).rejects.toMatchObject({ code: "not_found" });
    expect((await queries.sheetSummaryForSlot(assessor, day.slot.id))?.hiddenMinors).toBe(1);
  });

  it("saves link scores with validation, an anonymous audit, one staff alert per 10 minutes and a conflict check", async () => {
    const day = await sharedDay(2);
    const startedAt = new Date(Date.now() - 1000);
    // Every save in one 10-minute alert bucket (the bucket comes from the save time), on the interview date.
    const bucket = Math.floor(Date.now() / 600_000) * 600_000;
    const t0 = new Date(Math.max(bucket + 1000, Date.parse(`${today()}T00:00:00+05:30`) + 1000));
    const at = (seconds: number) => new Date(Math.min(t0.getTime() + seconds * 1000, bucket + 599_000));

    // A decision needs every score.
    await expect(pub.saveLinkScore(linkInput(day.token, { number: "1", score_trade_skill: "4", decision: "selected" }), meta())).rejects.toMatchObject({
      code: "validation",
      fieldErrors: { score_safety: [expect.any(String)] },
    });
    // A key that is not on the sheet.
    await expect(pub.saveLinkScore(linkInput(day.token, { number: "1", score_attitude: "4" }), meta())).rejects.toMatchObject({ code: "validation" });

    const saved = await pub.saveLinkScore(linkInput(day.token, { number: "1", score_trade_skill: "4", score_safety: "5", decision: "selected", note: "Strong root pass" }), meta(), at(0));
    expect(saved).toMatchObject({ number: 1, nextNumber: 2 });
    const [first] = await rows(day.sheetId);
    expect(first).toMatchObject({ scores: { trade_skill: 4, safety: 5 }, decision: "selected", note: "Strong root pass", interviewerName: "A. Rahman", source: "employer_link", scoredByUserId: null });

    const [entry] = await auditRows("interview_score.saved", day.sheetId);
    expect(entry).toMatchObject({ actorType: "anonymous", actorUserId: null });
    expect(JSON.stringify(entry?.metadata)).not.toMatch(/root pass|Rahman|Ravi/);

    const alerts = async () => (await fx.tasksSince(startedAt, "notifications.dispatch")).filter((t) => t.payload.event === "interview_scores.submitted" && (t.payload.data as { slotCode?: string }).slotCode === day.slot.code);
    const [alert] = await alerts();
    const payload = alert!.payload as { recipients: { userId: string }[]; data: Record<string, unknown>; link: string };
    expect(payload.recipients.map((r) => r.userId).sort()).toEqual([owner.user.id, assessor.user.id].sort());
    expect(payload.data).toMatchObject({ scored: 1, selected: 1, notScored: 1, requirementCode: day.req.code });
    expect(payload.link).toBe(`/admin/bookings/${day.slot.id}/scores`);
    expect(JSON.stringify(payload)).not.toMatch(/root pass|Ravi|Rahman/);

    // Another interviewer still holding the old page: refused, not overwritten.
    await expect(pub.saveLinkScore(linkInput(day.token, { number: "1", score_trade_skill: "2" }), meta(), at(10))).rejects.toMatchObject({ code: "conflict" });
    await pub.saveLinkScore(linkInput(day.token, { number: "1", score_trade_skill: "3", score_safety: "5", decision: "selected", expectedScoredAt: first!.scoredAt!.toISOString() }), meta(), at(20));
    expect((await rows(day.sheetId))[0]!.scores).toEqual({ trade_skill: 3, safety: 5 });
    // Within ten minutes: no second alert.
    expect(await alerts()).toHaveLength(1);

    // Criteria are frozen once scored.
    await expect(service.saveCriteria(assessor, { slotId: day.slot.id, criteria: [TRADE] })).rejects.toMatchObject({ code: "invalid_state" });
    // A number that is not on this sheet.
    await expect(pub.saveLinkScore(linkInput(day.token, { number: "40", score_trade_skill: "3" }), meta())).rejects.toMatchObject({ code: "not_found" });
  });

  it("refuses an older version, a stopped or expired link, a cancelled day, the days before and the switch off", async () => {
    const day = await sharedDay(1);
    const again = await service.shareSheet(assessor, day.slot.id);
    expect(again.again).toBe(true);
    await expect(pub.saveLinkScore(linkInput(day.token, { number: "1", score_trade_skill: "3" }), meta())).rejects.toMatchObject({ code: "not_found" });
    expect(await pub.resolveSheetLink(day.token)).toEqual({ kind: "problem", state: "stopped" });
    const current = tokenOf(again.url);

    // Expired: after the end of the interview date plus 3 days.
    const later = new Date(linkExpiry(today(), 3).getTime() + 1000);
    await expect(pub.saveLinkScore(linkInput(current, { number: "1", score_trade_skill: "3" }), meta(), later)).rejects.toMatchObject({ code: "expired" });
    expect(await pub.resolveSheetLink(current, later)).toEqual({ kind: "problem", state: "expired" });

    // The switch off.
    await setFeatureFlag("ops.interview_scores", false, null);
    try {
      await expect(pub.saveLinkScore(linkInput(current, { number: "1", score_trade_skill: "3" }), meta())).rejects.toMatchObject({ code: "feature_off" });
      await expect(service.shareSheet(assessor, day.slot.id)).rejects.toMatchObject({ code: "feature_off" });
    } finally {
      await setFeatureFlag("ops.interview_scores", true, null);
    }

    // Stopped.
    const sheetId = day.sheetId;
    await service.stopSheet(assessor, sheetId);
    await expect(pub.saveLinkScore(linkInput(current, { number: "1", score_trade_skill: "3" }), meta())).rejects.toMatchObject({ code: "not_found" });
    await expect(service.currentLink(assessor, sheetId)).rejects.toMatchObject({ code: "invalid_state" });

    // A cancelled day.
    const other = await sharedDay(1);
    await db.update(s.bookingSlots).set({ status: "cancelled", cancelledAt: new Date() }).where(eq(s.bookingSlots.id, other.slot.id));
    await expect(pub.saveLinkScore(linkInput(other.token, { number: "1", score_trade_skill: "3" }), meta())).rejects.toMatchObject({ code: "cancelled" });
    expect(await pub.resolveSheetLink(other.token)).toEqual({ kind: "problem", state: "cancelled" });
    await expect(service.shareSheet(assessor, other.slot.id)).rejects.toMatchObject({ code: "invalid_state" });

    // Before the interview date: the list opens, scoring does not.
    const tomorrow = await sharedDay(1, { date: addDays(today(), 1) });
    expect((await pub.resolveSheetLink(tomorrow.token)).kind).toBe("open");
    await expect(pub.saveLinkScore(linkInput(tomorrow.token, { number: "1", score_trade_skill: "3" }), meta())).rejects.toMatchObject({ code: "invalid_state" });

    // A day too old for a new link; a forged token.
    const old = await makeSlot({ date: addDays(today(), -10) });
    await service.saveCriteria(assessor, { slotId: old.id, criteria: [TRADE] });
    await expect(service.shareSheet(assessor, old.id)).rejects.toMatchObject({ code: "invalid_state" });
    expect(await pub.resolveSheetLink(`${current.slice(0, -3)}abc`)).toEqual({ kind: "invalid" });
  });

  it("applies a decision to the booking result and moves the linked CV only when asked and allowed", async () => {
    const day = await sharedDay(2);
    const [p1, p2] = day.people as [{ id: string; name: string; phone: string }, { id: string; name: string; phone: string }];
    const [cv] = await db
      .insert(s.cvSubmissions)
      .values({ code: `VSG-CV-I${unique()}`, name: p1.name, phone: p1.phone, tradeLabel: "Pipe welder", status: "received", consentToContact: true })
      .returning({ id: s.cvSubmissions.id });
    await pub.saveLinkScore(linkInput(day.token, { number: "1", score_trade_skill: "5", score_safety: "4", decision: "selected" }), meta());
    await pub.saveLinkScore(linkInput(day.token, { number: "2", score_trade_skill: "3", score_safety: "3", decision: "waitlisted" }), meta());

    const page = await queries.getSheetForSlot(assessor, day.slot.id);
    expect(page?.links.get(p1.id)?.cv?.id).toBe(cv!.id);
    const [r1, r2] = await rows(day.sheetId);

    // Nothing is applied automatically.
    const [booking1] = await db.select().from(s.slotBookings).where(eq(s.slotBookings.id, p1.id));
    expect(booking1!.outcome).toBeNull();
    expect((await queries.listUnappliedDecisions(assessor, 10)).filter((u) => u.slotId === day.slot.id)).toHaveLength(2);

    const applied = await service.applyDecision(assessor, { scoreId: r1!.id, decision: "selected", moveCv: true });
    expect(applied.cv).toMatchObject({ moved: true });
    const [after1] = await db.select().from(s.slotBookings).where(eq(s.slotBookings.id, p1.id));
    expect(after1).toMatchObject({ outcome: "selected", status: "attended" });
    const [cvAfter] = await db.select().from(s.cvSubmissions).where(eq(s.cvSubmissions.id, cv!.id));
    expect(cvAfter!.status).toBe("selected");
    const [appliedAudit] = await auditRows("interview_score.applied", day.sheetId);
    expect(appliedAudit?.metadata).toMatchObject({ number: 1, to: "selected", cvMoved: true });

    // Staff without candidates.view: no CV is resolved, only the booking result is set.
    const noCv = await service.applyDecision(assessorNoCv, { scoreId: r2!.id, decision: "waitlisted", moveCv: true });
    expect(noCv.cv).toBeNull();
    const [after2] = await db.select().from(s.slotBookings).where(eq(s.slotBookings.id, p2.id));
    expect(after2!.outcome).toBe("waitlisted");

    // The employer changes their mind after it was applied: shown as changed, listed again.
    const before = (await rows(day.sheetId))[1]!;
    await pub.saveLinkScore(linkInput(day.token, { number: "2", score_trade_skill: "3", score_safety: "3", decision: "not_selected", expectedScoredAt: before.scoredAt!.toISOString() }), meta());
    const changedRow = (await rows(day.sheetId))[1]!;
    expect(applyState(changedRow, "waitlisted")).toBe("changed");
    const pending = (await queries.listUnappliedDecisions(assessor, 10)).filter((u) => u.slotId === day.slot.id);
    expect(pending).toEqual([expect.objectContaining({ number: 2, decision: "not_selected", changed: true })]);
    expect(JSON.stringify(pending)).not.toContain(p2.name);

    // Staff load "Apply: Not selected", then the employer switches to Selected before the click: nothing is applied.
    const race = await sharedDay(1);
    const racer = race.people[0]!;
    await pub.saveLinkScore(linkInput(race.token, { number: "1", score_trade_skill: "2", score_safety: "2", decision: "not_selected" }), meta());
    const [seen] = await rows(race.sheetId);
    await pub.saveLinkScore(linkInput(race.token, { number: "1", score_trade_skill: "5", score_safety: "5", decision: "selected", expectedScoredAt: seen!.scoredAt!.toISOString() }), meta());
    await expect(service.applyDecision(assessor, { scoreId: seen!.id, decision: "not_selected", moveCv: false })).rejects.toMatchObject({ code: "conflict" });
    const [untouched] = await db.select().from(s.slotBookings).where(eq(s.slotBookings.id, racer.id));
    expect(untouched!.outcome).toBeNull();
    expect((await rows(race.sheetId))[0]).toMatchObject({ decision: "selected", appliedDecision: null });
    expect((await service.applyDecision(assessor, { scoreId: seen!.id, decision: "selected", moveCv: false })).decision).toBe("selected");
    expect(applyState((await rows(race.sheetId))[0]!, "selected")).toBe("done");

    // A person without a decision cannot be applied.
    const blank = await sharedDay(1);
    const [blankRow] = await rows(blank.sheetId);
    await expect(service.applyDecision(assessor, { scoreId: blankRow!.id, decision: "selected", moveCv: false })).rejects.toMatchObject({ code: "invalid_state" });
  });

  it("lets staff type in a paper sheet without alerting anyone", async () => {
    const day = await sharedDay(1);
    const startedAt = new Date(Date.now() - 1000);
    const saved = await service.saveStaffScore(assessor, staffScoreFormSchema.parse({ sheetId: day.sheetId, number: "1", score_trade_skill: "2", score_safety: "3", decision: "not_selected", interviewerName: "Mr. Faisal" }));
    expect(saved.number).toBe(1);
    expect((await rows(day.sheetId))[0]).toMatchObject({ source: "staff", scoredByUserId: assessor.user.id, interviewerName: "Mr. Faisal" });
    const alerts = (await fx.tasksSince(startedAt, "notifications.dispatch")).filter((t) => t.payload.event === "interview_scores.submitted" && (t.payload.data as { slotCode?: string }).slotCode === day.slot.code);
    expect(alerts).toHaveLength(0);
    await expect(service.saveStaffScore(owner, staffScoreFormSchema.parse({ sheetId: day.sheetId, number: "1" }))).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets Employer Portal members of the requirement's organisation score, and nobody else", async () => {
    const day = await sharedDay(2);
    const member = await makeMember(day.organizationId!);
    const outsider = await makeMember(await makeOrg());

    const listed = await queries.listPortalSheets(member, day.req.id);
    expect(listed.map((l) => l.sheetId)).toEqual([day.sheetId]);
    expect(await queries.listPortalSheets(outsider, day.req.id)).toEqual([]);
    expect(await queries.loadPortalSheet(outsider, day.req.id, day.sheetId)).toBeNull();

    await pub.saveMemberScore(member, portalScoreFormSchema.parse({ sheetId: day.sheetId, number: "2", score_trade_skill: "4", score_safety: "4", decision: "selected" }));
    expect((await rows(day.sheetId))[1]).toMatchObject({ source: "employer_portal", scoredByUserId: member.user.id, interviewerName: member.user.displayName });
    await expect(pub.saveMemberScore(outsider, portalScoreFormSchema.parse({ sheetId: day.sheetId, number: "1", score_trade_skill: "4" }))).rejects.toMatchObject({ code: "not_found" });

    // Once the link is stopped, the portal closes too.
    await service.stopSheet(assessor, day.sheetId);
    expect(await queries.listPortalSheets(member, day.req.id)).toEqual([]);
    await expect(pub.saveMemberScore(member, portalScoreFormSchema.parse({ sheetId: day.sheetId, number: "1", score_trade_skill: "4" }))).rejects.toMatchObject({ code: "not_found" });
  });

  it("summarises per requirement and counts the week for the owner report", async () => {
    const from = new Date(Date.now() - 60_000);
    const day = await sharedDay(2);
    await pub.saveLinkScore(linkInput(day.token, { number: "1", score_trade_skill: "4", score_safety: "5", decision: "selected" }), meta());
    await pub.saveLinkScore(linkInput(day.token, { number: "2", score_trade_skill: "2" }), meta());
    const results = await queries.listRequirementResults(assessor, day.req.id);
    expect(results.days).toHaveLength(1);
    expect(results.criteria).toEqual([
      { key: "trade_skill", label: "Trade skill", average: 3, count: 2 },
      { key: "safety", label: "Safety", average: 5, count: 1 },
    ]);
    expect(results.people.map((p) => p.number).sort()).toEqual([1, 2]);
    const counts = await queries.countScoredBetween(from, new Date(Date.now() + 60_000));
    expect(counts.people).toBeGreaterThanOrEqual(2);
    expect(counts.selected).toBeGreaterThanOrEqual(1);
    expect(Object.keys(counts).sort()).toEqual(["applied", "days", "hold", "notSelected", "people", "selected"]);
    // A new sheet of the same requirement starts from these criteria.
    const next = await makeSlot({ requirementId: day.req.id, date: addDays(today(), 7) });
    expect(await queries.defaultCriteriaForSlot({ id: next.id, requirementId: day.req.id })).toEqual([TRADE, SAFETY]);
  });

  it("deletes the sheets of old interview days and keeps recent ones", async () => {
    const recent = await sharedDay(1);
    await pub.saveLinkScore(linkInput(recent.token, { number: "1", score_trade_skill: "4" }), meta());
    const oldSlot = await makeSlot({ date: addDays(today(), -365 * 3) });
    const oldBooking = await makeBooking(oldSlot.id);
    await service.saveCriteria(assessor, { slotId: oldSlot.id, criteria: [TRADE] });
    const oldSheet = await sheetFor(oldSlot.id);
    await db.update(s.interviewScores).set({ scores: { trade_skill: 3 }, decision: "selected", source: "staff", scoredAt: new Date() }).where(eq(s.interviewScores.sheetId, oldSheet.id));
    await db.update(s.slotBookings).set({ outcome: "selected", outcomeAt: new Date() }).where(eq(s.slotBookings.id, oldBooking.id));

    const result = await service.deleteOldScores();
    expect(result.sheets).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(s.interviewScoreSheets).where(eq(s.interviewScoreSheets.id, oldSheet.id))).toHaveLength(0);
    expect(await rows(oldSheet.id)).toHaveLength(0);
    expect(await rows(recent.sheetId)).toHaveLength(1);
    // The applied result stays on the booking.
    const [kept] = await db.select().from(s.slotBookings).where(eq(s.slotBookings.id, oldBooking.id));
    expect(kept!.outcome).toBe("selected");
    // Idempotent.
    expect((await service.deleteOldScores()).sheets).toBe(0);
  });
});
