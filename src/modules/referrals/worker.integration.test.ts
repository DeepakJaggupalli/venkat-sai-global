/**
 * Refer a friend for workers (attribution of /send-cv codes, worker links, the worker's list, staff reads) against an
 * ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_refer_friend
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_refer_friend npx vitest run src/modules/referrals --no-file-parallelism
 *   node scripts/test-db.mjs vsg_test_refer_friend --drop
 * The tests change referrals.monthly_limit and the site.referrals / talent.refer_friend switches and put them back.
 */
import { randomInt, randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /\/vsg_(?:t|test|r)_[a-z0-9_]+(?:\?|$)/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Refer a friend for workers (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_t_* / vsg_test_* / vsg_r_* database", () => undefined);
    return;
  }

  const { and, eq, sql } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { getSetting, setSetting, isFeatureEnabled, setFeatureFlag } = await import("@/modules/settings");
  const cv = await import("@/modules/operations/cv-submissions");
  const { cvSubmissionSchema } = await import("@/modules/operations/cv-submission-schemas");
  const svc = await import("./service");
  const { referralPhoneHash } = await import("./attribute");
  const worker = await import("./worker-service");
  const wq = await import("./worker-queries");
  const q = await import("./queries");
  const { referralFiltersSchema, referrerLinkSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type FeatureKey = import("@/config/features").FeatureKey;

  const page = { page: 1, pageSize: 50, offset: 0 };
  const phone = () => `+9197${String(randomInt(0, 1e8)).padStart(8, "0")}`;
  const ip = () => `ip-${randomUUID()}`;
  let categoryId = "";
  let savedLimit: unknown;
  const savedFlags = new Map<FeatureKey, boolean>();

  beforeAll(async () => {
    const [cat] = await db
      .insert(s.jobCategories)
      .values({ slug: `refer-welder-${randomUUID().slice(0, 6)}`, name: "Welder" })
      .returning({ id: s.jobCategories.id });
    categoryId = cat!.id;
    savedLimit = await getSetting("referrals.monthly_limit");
    for (const key of ["site.referrals", "talent.refer_friend"] as const) savedFlags.set(key, await isFeatureEnabled(key));
  });

  afterEach(async () => {
    await setSetting("referrals.monthly_limit", savedLimit as number, null);
    for (const [key, on] of savedFlags) await setFeatureFlag(key, on, null);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function makeStaff(permissions: string[]): Promise<StaffContext> {
    const [u] = await db.insert(s.users).values({ displayName: "Refer staff", email: `rf-${randomUUID()}@vsg-test.invalid`, emailVerifiedAt: new Date(), isStaff: true }).returning();
    return {
      user: { id: u!.id, email: u!.email, phone: null, emailVerifiedAt: u!.emailVerifiedAt, phoneVerifiedAt: null, displayName: u!.displayName, avatarFileId: null, status: u!.status, isStaff: true, locale: u!.locale, timezone: null, hasPassword: false, twoFactorEnabled: false },
      roleKeys: ["test"],
      permissions: new Set(permissions),
      isSuperAdmin: false,
    };
  }

  /** A People Portal account; `verified` sets phoneVerifiedAt; `minor` adds a child's date of birth. */
  async function account(opts: { verified?: boolean; minor?: boolean; name?: string } = {}) {
    const number = phone();
    const [u] = await db
      .insert(s.users)
      .values({ displayName: opts.name ?? "Ravi Kumar", email: `rw-${randomUUID()}@vsg-test.invalid`, phone: number, phoneVerifiedAt: opts.verified === false ? null : new Date() })
      .returning();
    const dob = opts.minor ? new Date(Date.now() - 15 * 365 * 24 * 3600 * 1000) : new Date("1990-01-01");
    await db.insert(s.candidateProfiles).values({ userId: u!.id, dateOfBirth: dob.toISOString().slice(0, 10) });
    return { id: u!.id, phone: number, phoneVerifiedAt: u!.phoneVerifiedAt, displayName: u!.displayName };
  }

  async function publicReferrer(name = "Public Referrer") {
    const input = referrerLinkSchema.parse({ name, phone: phone(), consentToContact: "true" });
    const link = await svc.getReferrerLink(input, { ipHash: ip() });
    const [row] = await db.select().from(s.referrers).where(eq(s.referrers.code, link.code));
    return row!;
  }

  async function send(referralCode: string | null, number = phone(), name = "Suresh Babu Naidu") {
    const input = cvSubmissionSchema.parse({ name, phone: number, trade: categoryId, consentToContact: "true", ...(referralCode ? { referralCode } : {}) });
    const result = await cv.submitCvSubmission(input, null, { ipHash: ip() });
    const [row] = await db.select().from(s.cvSubmissions).where(eq(s.cvSubmissions.code, result.code!));
    const [attribution] = await db.select().from(s.referralAttributions).where(eq(s.referralAttributions.cvSubmissionId, row!.id));
    return { row: row!, attribution: attribution ?? null };
  }

  async function friendNotices(userId: string) {
    return db
      .select()
      .from(s.backgroundJobs)
      .where(and(sql`${s.backgroundJobs.payload}->>'event' = 'referral.friend_applied'`, sql`${s.backgroundJobs.payload}::text like ${`%${userId}%`}`));
  }

  it("counts a new friend: the CV keeps the code, the row has a keyed hash, the verified account is told", async () => {
    const me = await account();
    const link = await worker.getMyWorkerReferralLink(me);
    const friendPhone = phone();
    const { row, attribution } = await send(link.code, friendPhone);
    expect(row.referralCode).toBe(link.code);
    expect(attribution).toMatchObject({ outcome: "counted", byStaff: false, decidedByUserId: null, phoneHash: referralPhoneHash(friendPhone) });
    expect(attribution!.phoneHash).not.toContain(friendPhone.slice(-6));
    const notices = await friendNotices(me.id);
    expect(notices).toHaveLength(1);
    expect(JSON.stringify(notices[0]!.payload)).not.toContain(friendPhone);
    expect(JSON.stringify(notices[0]!.payload)).not.toContain("Suresh");
    const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, row.id), eq(s.auditLogs.action, "referral.attributed")));
    expect(audits[0]?.metadata).toMatchObject({ outcome: "counted" });
    expect(JSON.stringify(audits[0]?.metadata)).not.toContain(friendPhone);
  });

  it("tells nobody without a verified account, or while talent.refer_friend is off", async () => {
    const unverified = await account({ verified: false });
    const ref = await svc.insertReferrer({ name: "Unverified", phone: unverified.phone });
    await send(ref!.code);
    expect(await friendNotices(unverified.id)).toHaveLength(0);

    const me = await account();
    const link = await worker.getMyWorkerReferralLink(me);
    await setFeatureFlag("talent.refer_friend", false, null);
    const { attribution } = await send(link.code);
    expect(attribution?.outcome).toBe("counted");
    expect(await friendNotices(me.id)).toHaveLength(0);
  });

  it("drops unknown and paused codes, and every code while site.referrals is off", async () => {
    const unknown = await send("ZZZZ99");
    expect(unknown.row.referralCode).toBeNull();
    expect(unknown.attribution).toBeNull();

    const paused = await publicReferrer("Paused Referrer");
    await svc.setReferrerStatus(await makeStaff(["candidates.manage"]), { id: paused.id, status: "blocked" });
    const blocked = await send(paused.code);
    expect(blocked.row.referralCode).toBeNull();
    expect(blocked.attribution).toBeNull();

    const active = await publicReferrer("Switched Off");
    await setFeatureFlag("site.referrals", false, null);
    const off = await send(active.code);
    expect(off.row.referralCode).toBeNull();
    expect(off.attribution).toBeNull();
  });

  it("does not count the referrer's own number or a number we already had, and keeps updatedAt", async () => {
    const ref = await publicReferrer("Self Referrer");
    const self = await send(ref.code, ref.phone);
    expect(self.attribution?.outcome).toBe("self_referral");
    expect(self.row.referralCode).toBeNull();
    expect(self.row.updatedAt.getTime()).toBe(self.row.createdAt.getTime());

    const earlier = phone();
    await send(null, earlier);
    const known = await send(ref.code, earlier);
    expect(known.attribution?.outcome).toBe("already_known");
    expect(known.row.referralCode).toBeNull();
  });

  it("counts one new number only once when two links send it at the same moment", async () => {
    const a = await publicReferrer("Race A");
    const b = await publicReferrer("Race B");
    const friend = phone();
    const results = await Promise.all([send(a.code, friend), send(b.code, friend)]);
    expect(results.map((r) => r.attribution?.outcome).sort()).toEqual(["already_known", "counted"]);
    const counted = await db.select().from(s.referralAttributions).where(and(eq(s.referralAttributions.phoneHash, referralPhoneHash(friend)), eq(s.referralAttributions.outcome, "counted")));
    expect(counted).toHaveLength(1);
  });

  it("stops at the monthly limit; last month's friends do not count against it", async () => {
    await setSetting("referrals.monthly_limit", 2, null);
    const ref = await publicReferrer("Limit Referrer");
    const first = await send(ref.code);
    // Backdate the first one to last month: it no longer counts against this month.
    await db.update(s.referralAttributions).set({ createdAt: new Date(Date.now() - 40 * 24 * 3600 * 1000) }).where(eq(s.referralAttributions.id, first.attribution!.id));
    expect((await send(ref.code)).attribution?.outcome).toBe("counted");
    expect((await send(ref.code)).attribution?.outcome).toBe("counted");
    const over = await send(ref.code);
    expect(over.attribution?.outcome).toBe("monthly_limit");
    expect(over.row.referralCode).toBeNull();

    // Staff can still link it by hand; that ignores the limit and is recorded as their decision.
    const staff = await makeStaff(["candidates.manage"]);
    await svc.linkCvToReferrer(staff, { cvReference: over.row.code, referralCode: ref.code });
    const [after] = await db.select().from(s.referralAttributions).where(eq(s.referralAttributions.cvSubmissionId, over.row.id));
    expect(after).toMatchObject({ outcome: "counted", byStaff: true, decidedByUserId: staff.user.id });

    const people = await q.listReferrers(staff, referralFiltersSchema.parse({ view: "referrers", q: ref.code }), page);
    expect(people.items[0]).toMatchObject({ source: "refer_page", countedThisMonth: 3, referredCount: 4 });
  });

  it("gives a People Portal worker one link for their verified number, reusing an existing /refer link unchanged", async () => {
    const me = await account({ name: "Prasad Rao" });
    const link = await worker.getMyWorkerReferralLink(me);
    const [row] = await db.select().from(s.referrers).where(eq(s.referrers.phone, me.phone));
    expect(row).toMatchObject({ code: link.code, name: "Prasad Rao", source: "people_portal", privacyNoticeVersion: expect.any(String) });
    expect(await worker.getMyWorkerReferralLink(me)).toEqual(link);

    const existing = await publicReferrer("Name From Refer Page");
    const sameNumber = await account({ name: "Different Name" });
    await db.update(s.users).set({ phone: null }).where(eq(s.users.id, sameNumber.id));
    const same = await worker.getMyWorkerReferralLink({ ...sameNumber, phone: existing.phone });
    expect(same.code).toBe(existing.code);
    const [unchanged] = await db.select().from(s.referrers).where(eq(s.referrers.id, existing.id));
    expect(unchanged).toMatchObject({ name: "Name From Refer Page", source: "refer_page" });

    const audits = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityId, row!.id), eq(s.auditLogs.action, "referrer.created")));
    expect(audits[0]?.metadata).toEqual({ source: "people_portal" });
  });

  it("refuses an unverified number and a paused link, and rate-limits per account", async () => {
    const unverified = await account({ verified: false });
    await expect(worker.getMyWorkerReferralLink(unverified)).rejects.toMatchObject({ code: "verify_phone" });

    const me = await account();
    const link = await worker.getMyWorkerReferralLink(me);
    const [row] = await db.select().from(s.referrers).where(eq(s.referrers.code, link.code));
    await svc.setReferrerStatus(await makeStaff(["candidates.manage"]), { id: row!.id, status: "blocked" });
    await expect(worker.getMyWorkerReferralLink(me)).rejects.toMatchObject({ code: "paused" });

    const busy = await account();
    for (let i = 0; i < 10; i++) await worker.getMyWorkerReferralLink(busy);
    await expect(worker.getMyWorkerReferralLink(busy)).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("makes a check-in link referrer from the CV behind the code, and lists counted friends by first name", async () => {
    const placed = await send(null, phone(), "K. Venkata Ramana");
    const code = `RF${String(randomInt(0, 1e10)).padStart(10, "0")}`;
    await db.insert(s.workerCheckins).values({ cvSubmissionId: placed.row.id, dayMark: 7, code });

    expect(await wq.getCheckinReferrals("ZZZZZZZZZZZZ")).toBeNull();
    await expect(worker.getCheckinReferralLink("ZZZZZZZZZZZZ", { ipHash: ip() })).rejects.toMatchObject({ code: "not_found" });

    const before = await wq.getCheckinReferrals(code.toLowerCase());
    expect(before).toMatchObject({ code, firstName: "Venkata", view: { link: null, items: [] } });

    const link = await worker.getCheckinReferralLink(code, { ipHash: ip() });
    const [row] = await db.select().from(s.referrers).where(eq(s.referrers.code, link.code));
    expect(row).toMatchObject({ phone: placed.row.phone, name: "K. Venkata Ramana", source: "checkin_link" });

    await send(link.code, phone(), "Mohan Rao Naidu");
    await send(link.code, row!.phone); // own number: never listed
    // A CV referred before attribution existed (code, no row) still counts.
    await db.insert(s.cvSubmissions).values({ code: `VSG-CV-${randomInt(1e6, 1e7)}`, name: "Legacy Friend", phone: phone(), tradeLabel: "Fitter", consentToContact: true, referralCode: link.code, status: "departed" });

    const after = await wq.getCheckinReferrals(code);
    expect(after!.view.link).toMatchObject({ code: link.code, active: true });
    expect(after!.view.items.map((i) => [i.firstName, i.stage]).sort()).toEqual(
      [
        ["Legacy", "placed"],
        ["Mohan", "received"],
      ].sort(),
    );
    expect(after!.view.counts).toMatchObject({ applied: 2, placed: 1, thisMonth: 1 });
    const json = JSON.stringify(after);
    for (const secret of ["Naidu", "Rao", row!.phone, placed.row.phone]) expect(json).not.toContain(secret);

    for (let i = 0; i < 4; i++) await worker.getCheckinReferralLink(code, { ipHash: ip() });
    await expect(worker.getCheckinReferralLink(code, { ipHash: ip() })).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("shows the home summary and the own view only for a verified phone", async () => {
    const unverified = await account({ verified: false });
    expect(await wq.workerReferralHomeSummary(unverified)).toBeNull();
    expect(await wq.getOwnWorkerReferrals(unverified)).toBeNull();
    const me = await account();
    expect(await wq.workerReferralHomeSummary(me)).toEqual({ hasLink: false, applied: 0 });
    const link = await worker.getMyWorkerReferralLink(me);
    await send(link.code);
    expect(await wq.workerReferralHomeSummary(me)).toEqual({ hasLink: true, applied: 1 });
    expect((await wq.getOwnWorkerReferrals(me))?.counts.applied).toBe(1);
  });

  it("lists not-counted CVs for staff with candidates.manage, filtered by reason, and shows who referred whom", async () => {
    const staff = await makeStaff(["candidates.manage"]);
    const ref = await publicReferrer("Staff View Referrer");
    const self = await send(ref.code, ref.phone, "Staff View Referrer");
    const friend = await send(ref.code, phone(), "Kiran Kumar");

    const all = await wq.listNotCountedReferrals(staff, referralFiltersSchema.parse({ view: "not_counted", referrer: ref.id }), page);
    expect(all.items.map((i) => [i.cvSubmissionId, i.outcome])).toEqual([[self.row.id, "self_referral"]]);
    const filtered = await wq.listNotCountedReferrals(staff, referralFiltersSchema.parse({ view: "not_counted", outcome: "monthly_limit", referrer: ref.id }), page);
    expect(filtered.total).toBe(0);
    await expect(wq.listNotCountedReferrals(await makeStaff(["candidates.view"]), referralFiltersSchema.parse({}), page)).rejects.toMatchObject({ code: "forbidden" });
    expect((await q.referralSummary(staff)).notCounted).toBeGreaterThanOrEqual(1);

    const friendCard = await wq.getCvReferralCard(staff, friend.row.id);
    expect(friendCard).toMatchObject({ referredBy: { referrerId: ref.id, code: ref.code, source: "refer_page", outcome: "counted", legacy: false }, referrals: null });
    // The referrer's own CV: not counted for itself, and their own link with one friend.
    const ownCard = await wq.getCvReferralCard(staff, self.row.id);
    expect(ownCard).toMatchObject({ referredBy: { outcome: "self_referral" }, referrals: { referrerId: ref.id, counted: 1, thisMonth: 1, notCounted: 1 } });
    expect(JSON.stringify(ownCard)).not.toContain(ref.phone);
    expect(await wq.getCvReferralCard(staff, (await send(null)).row.id)).toBeNull();
    await expect(wq.getCvReferralCard(await makeStaff(["candidates.view"]), friend.row.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("removes the attribution with its CV", async () => {
    const ref = await publicReferrer("Cascade Referrer");
    const { row, attribution } = await send(ref.code);
    expect(attribution).not.toBeNull();
    await db.delete(s.cvSubmissionStageEvents).where(eq(s.cvSubmissionStageEvents.submissionId, row.id));
    await db.delete(s.cvSubmissions).where(eq(s.cvSubmissions.id, row.id));
    expect(await db.select().from(s.referralAttributions).where(eq(s.referralAttributions.id, attribution!.id))).toHaveLength(0);
  });
});
