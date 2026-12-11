/**
 * Worker stories (sending, staff review, wording changes, withdrawal, retention, privacy) against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_worker_stories
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_worker_stories npx vitest run --project integration src/modules/worker-stories
 *   node scripts/test-db.mjs vsg_test_worker_stories --drop
 * The tests change the site.worker_stories switch and the stories.* settings and put them back.
 */
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /\/vsg_(?:t|test|r)_[a-z0-9_]+(?:\?|$)/.test(process.env.DATABASE_URL ?? "");
const STORAGE_DIR = path.resolve(process.env.VSG_TEST_STORAGE_DIR ?? path.join(process.cwd(), "..", "VenkatSaiGlobal-work", "docs-test", "storage-stories"));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("Worker stories (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_t_* / vsg_test_* / vsg_r_* database", () => undefined);
    return;
  }
  Object.assign(process.env, { STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: STORAGE_DIR, CLAMAV_HOST: "" });

  const { and, eq, inArray, sql } = await import("drizzle-orm");
  const sharp = (await import("sharp")).default;
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag, setSetting } = await import("@/modules/settings");
  const { createUser, staffContext } = await import("@/modules/organizations/testing");
  const worker = await import("./worker");
  const svc = await import("./service");
  const q = await import("./queries");
  const { runWorkerStoriesDaily } = await import("./retention");
  const schemas = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type StoryActor = import("./worker").StoryActor;

  const DAY = 86_400_000;
  const SETTING_KEYS = ["stories.confirm_days", "stories.closed_keep_days"];
  let savedSettings: (typeof s.platformSettings.$inferSelect)[] = [];
  let savedFlags: (typeof s.featureFlags.$inferSelect)[] = [];
  let manager: StaffContext;
  let reviewer: StaffContext;
  let viewer: StaffContext;
  let png: Uint8Array;
  let seq = 0;
  const RUN = randomBytes(2).toString("hex").toUpperCase();

  beforeAll(async () => {
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
    await db.insert(s.countries).values({ code: "QA", name: "Qatar" }).onConflictDoNothing();
    savedSettings = await db.select().from(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    savedFlags = await db.select().from(s.featureFlags).where(eq(s.featureFlags.key, "site.worker_stories"));
    await setFeatureFlag("site.worker_stories", true, null);
    manager = staffContext(await createUser({ isStaff: true, displayName: "Stories manager" }), ["candidates.view", "candidates.manage", "candidates.view_contact"]);
    reviewer = staffContext(await createUser({ isStaff: true, displayName: "Stories reviewer" }), ["candidates.manage"]);
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Stories viewer" }), ["candidates.view"]);
    png = new Uint8Array(await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 20, g: 160, b: 150 } } }).png().toBuffer());
  });

  afterEach(async () => {
    await setFeatureFlag("site.worker_stories", true, null);
  });

  afterAll(async () => {
    await db.delete(s.platformSettings).where(inArray(s.platformSettings.key, SETTING_KEYS));
    if (savedSettings.length) await db.insert(s.platformSettings).values(savedSettings);
    await db.delete(s.featureFlags).where(eq(s.featureFlags.key, "site.worker_stories"));
    if (savedFlags.length) await db.insert(s.featureFlags).values(savedFlags);
    await pool.end();
    await fs.rm(STORAGE_DIR, { recursive: true, force: true });
  });

  const phone = () => `+9195${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const ip = () => `ip-${randomUUID()}`;
  const checkinCode = () => randomBytes(6).toString("hex").toUpperCase();

  async function cv(overrides: Partial<typeof s.cvSubmissions.$inferInsert> = {}) {
    seq += 1;
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-S${RUN}${String(seq).padStart(3, "0")}`,
        name: "K. Ravi Kumar",
        phone: phone(),
        tradeLabel: "TIG welder",
        preferredCountryCode: "QA",
        consentToContact: true,
        status: "departed",
        statusChangedAt: new Date(),
        ...overrides,
      })
      .returning();
    return row!;
  }

  /** A departed CV with a check-in link. */
  async function placed(overrides: Partial<typeof s.cvSubmissions.$inferInsert> = {}) {
    const row = await cv(overrides);
    const code = checkinCode();
    await db.insert(s.workerCheckins).values({ cvSubmissionId: row.id, dayMark: 30, code, status: "due" });
    return { cv: row, code, actor: { via: "checkin", code } as StoryActor };
  }

  /** A People Portal account whose verified phone matches a departed CV. */
  async function portal(opts: { verified?: boolean; minor?: boolean; status?: "departed" | "selected" } = {}) {
    const number = phone();
    const [u] = await db
      .insert(s.users)
      .values({ displayName: "Ravi Kumar", email: `st-${randomUUID()}@vsg-test.invalid`, phone: number, phoneVerifiedAt: opts.verified === false ? null : new Date() })
      .returning();
    const row = await cv({ phone: number, status: opts.status ?? "departed" });
    const actor: StoryActor = { via: "portal", user: { id: u!.id, phone: u!.phone, phoneVerifiedAt: u!.phoneVerifiedAt }, minor: Boolean(opts.minor) };
    return { userId: u!.id, cv: row, actor };
  }

  function input(via: StoryActor, overrides: Record<string, unknown> = {}) {
    return schemas.storySubmitSchema.parse({
      ...(via.via === "checkin" ? { via: "checkin", code: via.code } : { via: "portal" }),
      story: "The company met me at the airport. The camp is clean and the work is steady.",
      helped: "They explained the contract before I signed it.",
      trade: "TIG welder",
      countryCode: "QA",
      locale: "en",
      nameStyle: "first_name",
      consentToPublish: "on",
      ...overrides,
    });
  }

  const send = (actor: StoryActor, overrides: Record<string, unknown> = {}, photo: { data: Uint8Array; name: string; type: string } | null = null) =>
    worker.submitStory(actor, input(actor, overrides), photo, { ipHash: ip() });

  async function story(id: string) {
    const [row] = await db.select().from(s.workerStories).where(eq(s.workerStories.id, id));
    return row!;
  }

  async function jobs(dedupeKey: string) {
    return db.select().from(s.backgroundJobs).where(eq(s.backgroundJobs.dedupeKey, dedupeKey));
  }

  const approve = (id: string, placement: Record<string, unknown> = { onStoriesPage: "on" }) => svc.decideStory(manager, schemas.storyDecisionSchema.parse({ id, decision: "approve", ...placement }));

  it("takes a story from a verified People Portal account: pending, consent kept, staff told without the text", async () => {
    const me = await portal();
    const { storyId } = await send(me.actor);
    const row = await story(storyId!);
    expect(row).toMatchObject({ status: "pending", source: "talent_portal", authorUserId: me.userId, cvSubmissionId: me.cv.id, displayName: "Ravi", consentToPublish: true, consentVersion: "2026-12", showPhoto: false });
    const consents = await db.select().from(s.consentRecords).where(and(eq(s.consentRecords.userId, me.userId), eq(s.consentRecords.purpose, "testimonial_publication")));
    expect(consents).toHaveLength(1);
    expect(consents[0]).toMatchObject({ granted: true, policyVersion: "2026-12" });
    const [job] = await jobs(`notify-staff:story-received:${storyId}`);
    expect(job?.payload).toMatchObject({ event: "story.received", data: { trade: "TIG welder", country: "Qatar", via: "People Portal account" } });
    expect(JSON.stringify(job?.payload)).not.toContain("airport");
    expect(JSON.stringify(job?.payload)).not.toContain("Ravi");

    await expect(send(me.actor)).rejects.toMatchObject({ code: "already_shared" });
    expect(await worker.storyHomeState(me.actor.via === "portal" ? me.actor.user : (null as never))).toBeNull();
    const view = await worker.getStoryOwnerView(me.actor);
    expect(view).toMatchObject({ eligible: false, reason: null, story: { id: storyId, status: "pending", live: false } });
  });

  it("refuses unverified phones, minors and workers who have not travelled", async () => {
    await expect(send((await portal({ verified: false })).actor)).rejects.toMatchObject({ code: "verify_phone" });
    await expect(send((await portal({ minor: true })).actor)).rejects.toMatchObject({ code: "minor" });
    const waiting = await portal({ status: "selected" });
    await expect(send(waiting.actor)).rejects.toMatchObject({ code: "not_eligible" });
    expect(await worker.storyHomeState(waiting.actor.via === "portal" ? waiting.actor.user : (null as never))).toBeNull();
    await expect(send({ via: "checkin", code: "ZZZZZZZZZZZZ" })).rejects.toMatchObject({ code: "link_expired" });
    expect(await worker.checkinHasStory("ZZZZZZZZZZZZ")).toBeNull();
  });

  it("drops honeypot hits without saving anything", async () => {
    const p = await placed();
    expect(await send(p.actor, { website: "https://spam.example" })).toEqual({ storyId: null });
    expect(await worker.checkinHasStory(p.code)).toBe(false);
  });

  it("publishes an approved check-in story with its photo only on the pages staff chose", async () => {
    const p = await placed();
    await expect(send(p.actor, { showPhoto: "on" })).rejects.toMatchObject({ code: "photo_missing" });
    const { storyId } = await send(p.actor, { showPhoto: "on", nameStyle: "initials", locale: "te" }, { data: png, name: "me.png", type: "image/png" });
    const row = await story(storyId!);
    expect(row).toMatchObject({ source: "checkin_link", authorUserId: null, displayName: "K. R. K.", showPhoto: true, locale: "te" });
    expect(row.photoFileId).toBeTruthy();
    const [file] = await db.select().from(s.files).where(eq(s.files.id, row.photoFileId!));
    expect(file).toMatchObject({ purpose: "worker_story_photo", visibility: "private" });
    expect(await q.publicStoryPhoto(storyId!)).toBeNull();

    await expect(approve(storyId!, { onTradePage: "on", tradeSlug: "astronaut" })).rejects.toThrow("trade page");
    await expect(approve(storyId!, { onTradePage: "on" })).rejects.toThrow("Choose the trade page");
    await expect(svc.decideStory(viewer, schemas.storyDecisionSchema.parse({ id: storyId, decision: "approve" }))).rejects.toMatchObject({ code: "forbidden" });
    const result = await approve(storyId!, { onStoriesPage: "on", onCountryPage: "on", pinned: "on" });
    expect(result.status).toBe("approved");
    expect(result.paths).toEqual(expect.arrayContaining(["/stories", "/success-stories", "/jobs-abroad/qatar"]));
    const after = await story(storyId!);
    expect(after.publishedAt).toBeInstanceOf(Date);
    expect(after).toMatchObject({ onStoriesPage: true, onCountryPage: true, pinned: true, reviewedByUserId: manager.user.id });

    const list = await q.listPublicStories(q.storiesPage(1));
    const card = list.items.find((i) => i.id === storyId);
    expect(card).toMatchObject({ displayName: "K. R. K.", countryName: "Qatar", hasPhoto: true, locale: "te" });
    expect(Object.keys(card!)).not.toContain("cvSubmissionId");
    expect((await q.storiesForCountryPage("QA", 50)).map((i) => i.id)).toContain(storyId);
    expect((await q.storiesForTradePage("welder", 50)).map((i) => i.id)).not.toContain(storyId);
    expect((await q.publicStoryPhoto(storyId!))?.id).toBe(row.photoFileId);
    expect(await q.countPublicStories()).toBeGreaterThan(0);
    expect(await q.countPublicStories({ country: "qa" })).toBeGreaterThan(0);
    expect(await worker.checkinHasStory(p.code)).toBe(true);

    // The worker's "See it on the website" points at the /stories page that lists the card.
    const view = (await worker.getStoryOwnerView(p.actor))?.story?.view;
    expect(view).toMatchObject({ kind: "stories" });
    const page = view?.kind === "stories" ? view.page : 0;
    expect((await q.listPublicStories(q.storiesPage(page))).items.map((i) => i.id)).toContain(storyId);

    // Never served while the malware scan is waiting, failed or found something (the /media rule).
    for (const scanStatus of ["pending", "error", "infected"] as const) {
      await db.update(s.files).set({ scanStatus }).where(eq(s.files.id, row.photoFileId!));
      expect(await q.publicStoryPhoto(storyId!), scanStatus).toBeNull();
      expect((await q.listPublicStories(q.storiesPage(page))).items.find((i) => i.id === storyId)?.hasPhoto, scanStatus).toBe(false);
    }
    await db.update(s.files).set({ scanStatus: "clean" }).where(eq(s.files.id, row.photoFileId!));
    expect((await q.publicStoryPhoto(storyId!))?.id).toBe(row.photoFileId);

    await setFeatureFlag("site.worker_stories", false, null);
    expect((await q.listPublicStories(q.storiesPage(1))).items).toHaveLength(0);
    expect(await q.countPublicStories()).toBe(0);
    expect(await q.publicStoryPhoto(storyId!)).toBeNull();
  });

  it("lets staff fix spelling only, keeping the worker's first words", async () => {
    const p = await placed();
    const { storyId } = await send(p.actor, { story: "The compny met me at the airport and the camp is clean.", helped: "" });
    await expect(svc.fixStoryTypos(manager, schemas.storyTypoSchema.parse({ id: storyId, story: "The company met me at the airport and the camp is dirty." }))).rejects.toMatchObject({ code: "not_typo" });
    await expect(svc.fixStoryTypos(manager, schemas.storyTypoSchema.parse({ id: storyId, story: "The company met me at the airport and the camp is clean." }))).resolves.toBeTruthy();
    const row = await story(storyId!);
    expect(row).toMatchObject({ story: "The company met me at the airport and the camp is clean.", editKind: "typo", originalText: { story: "The compny met me at the airport and the camp is clean.", helped: null, advice: null } });
  });

  it("asks the worker before a wording change goes live, and tells their account", async () => {
    const me = await portal();
    const { storyId } = await send(me.actor, { story: "I am working in Doha for 2 years and the work is good." });
    const proposal = (text: string) => schemas.storyProposeSchema.parse({ id: storyId, story: text, onStoriesPage: "on" });
    await expect(svc.proposeStoryWording(manager, proposal("I am working in Doha for 3 years and the work is good."))).rejects.toMatchObject({ code: "numbers" });
    expect(await svc.proposeStoryWording(manager, proposal("I have worked in Doha for 2 years and the work is good."))).toEqual({ hasAccount: true });
    expect(await story(storyId!)).toMatchObject({ status: "awaiting_worker", proposedText: { story: "I have worked in Doha for 2 years and the work is good." } });
    const confirms = await db.select().from(s.backgroundJobs).where(sql`${s.backgroundJobs.dedupeKey} like ${`notify:story-confirm:${storyId}:%`}`);
    expect(confirms).toHaveLength(1);
    const user = me.actor.via === "portal" ? me.actor.user : (null as never);
    expect(await worker.storyHomeState(user)).toBe("confirm");

    const answer = await worker.answerStoryWording(me.actor, schemas.storyConfirmSchema.parse({ via: "portal", storyId, decision: "accept" }));
    expect(answer.status).toBe("approved");
    const row = await story(storyId!);
    expect(row).toMatchObject({ status: "approved", editKind: "confirmed", story: "I have worked in Doha for 2 years and the work is good.", proposedText: null, originalText: { story: "I am working in Doha for 2 years and the work is good." } });
    expect(row.publishedAt).toBeInstanceOf(Date);
    expect(await jobs(`notify:story-published:${storyId}`)).toHaveLength(1);
    await expect(worker.answerStoryWording(me.actor, schemas.storyConfirmSchema.parse({ via: "portal", storyId, decision: "accept" }))).rejects.toMatchObject({ code: "stale" });
  });

  it("puts the story back to approval when the worker keeps their words or does not answer in time", async () => {
    const p = await placed();
    const { storyId } = await send(p.actor);
    await svc.proposeStoryWording(manager, schemas.storyProposeSchema.parse({ id: storyId, story: "The company met me at the airport. The camp is clean and the work steady." }));
    const declined = await worker.answerStoryWording(p.actor, schemas.storyConfirmSchema.parse({ via: "checkin", code: p.code, storyId, decision: "decline" }));
    expect(declined.status).toBe("pending");
    expect(await story(storyId!)).toMatchObject({ status: "pending", proposalOutcome: "declined", proposedText: null });

    await svc.proposeStoryWording(manager, schemas.storyProposeSchema.parse({ id: storyId, story: "The company met me at the airport. The camp is clean, the work is steady." }));
    await db.update(s.workerStories).set({ proposedAt: new Date(Date.now() - 30 * DAY) }).where(eq(s.workerStories.id, storyId!));
    await setSetting("stories.confirm_days", 21, null);
    const summary = await runWorkerStoriesDaily();
    expect(summary.expired).toBeGreaterThanOrEqual(1);
    expect(await story(storyId!)).toMatchObject({ status: "pending", proposalOutcome: "expired", proposedText: null });
  });

  it("erases a withdrawn story at once, revokes the consent and tells staff when it had been public", async () => {
    const me = await portal();
    const { storyId } = await send(me.actor, { showPhoto: "on" }, { data: png, name: "me.png", type: "image/png" });
    const photoId = (await story(storyId!)).photoFileId!;
    await approve(storyId!);
    await expect(worker.withdrawStory({ via: "checkin", code: checkinCode() }, schemas.storyWithdrawSchema.parse({ via: "portal", storyId, confirm: "yes" }))).rejects.toMatchObject({ code: "link_expired" });
    const other = await portal();
    await expect(worker.withdrawStory(other.actor, schemas.storyWithdrawSchema.parse({ via: "portal", storyId, confirm: "yes" }))).rejects.toMatchObject({ code: "stale" });

    const out = await worker.withdrawStory(me.actor, schemas.storyWithdrawSchema.parse({ via: "portal", storyId, confirm: "yes" }));
    expect(out.paths).toContain("/stories");
    const row = await story(storyId!);
    expect(row).toMatchObject({ status: "withdrawn", story: null, helped: null, advice: null, displayName: null, photoFileId: null, showPhoto: false, consentToPublish: false, onStoriesPage: false });
    const [file] = await db.select().from(s.files).where(eq(s.files.id, photoId));
    expect(file?.deletedAt).toBeInstanceOf(Date);
    const consents = await db.select().from(s.consentRecords).where(and(eq(s.consentRecords.userId, me.userId), eq(s.consentRecords.purpose, "testimonial_publication")));
    expect(consents.map((c) => c.granted).sort()).toEqual([false, true]);
    expect(await jobs(`notify-staff:story-withdrawn:${storyId}`)).toHaveLength(1);
    expect((await q.listPublicStories(q.storiesPage(1))).items.map((i) => i.id)).not.toContain(storyId);
    expect(await worker.withdrawStory(me.actor, schemas.storyWithdrawSchema.parse({ via: "portal", storyId, confirm: "yes" }))).toEqual({ paths: [] });

    // A new story may follow a withdrawn one; old tombstones are deleted by the daily task.
    const again = await send(me.actor);
    expect(again.storyId).toBeTruthy();
    await db.update(s.workerStories).set({ withdrawnAt: new Date(Date.now() - 100 * DAY) }).where(eq(s.workerStories.id, storyId!));
    await setSetting("stories.closed_keep_days", 90, null);
    await runWorkerStoriesDaily();
    expect(await db.select().from(s.workerStories).where(eq(s.workerStories.id, storyId!))).toHaveLength(0);
  });

  it("withdraws every story of an erased account and exports a person's stories without staff notes", async () => {
    const me = await portal();
    const { storyId } = await send(me.actor);
    await svc.decideStory(manager, schemas.storyDecisionSchema.parse({ id: storyId, decision: "reject", staffNote: "Mentions another worker by name" }));
    const exported = await q.storiesForExport(me.userId);
    expect(exported).toHaveLength(1);
    expect(exported[0]).toMatchObject({ status: "rejected", trade: "TIG welder" });
    expect(JSON.stringify(exported)).not.toContain("another worker");

    const count = await db.transaction((tx) => worker.withdrawStoriesOfUser(me.userId, { tx, actor: "privacy" }));
    expect(count).toBe(1);
    expect(await story(storyId!)).toMatchObject({ status: "withdrawn", story: null, displayName: null });
  });

  it("exports and erases a check-in story of a CV that carries the account's verified phone", async () => {
    const p = await placed();
    const { storyId } = await send(p.actor, { showPhoto: "on" }, { data: png, name: "me.png", type: "image/png" });
    await approve(storyId!);
    const photoId = (await story(storyId!)).photoFileId!;
    const account = async (verified: boolean) => {
      const [u] = await db
        .insert(s.users)
        .values({ displayName: "Ravi Kumar", email: `st-${randomUUID()}@vsg-test.invalid`, phone: p.cv.phone, phoneVerifiedAt: verified ? new Date() : null })
        .returning({ id: s.users.id });
      return u!.id;
    };

    // An unverified number links nothing.
    const unverified = await account(false);
    expect(await q.storiesForExport(unverified)).toHaveLength(0);
    await db.delete(s.users).where(eq(s.users.id, unverified));

    const userId = await account(true);
    expect((await q.storiesForExport(userId)).map((r) => r.source)).toEqual(["checkin_link"]);
    // Account erasure runs this before it clears the phone, in the same transaction.
    expect(await db.transaction((tx) => worker.withdrawStoriesOfUser(userId, { tx, actor: "privacy" }))).toBe(1);
    expect(await story(storyId!)).toMatchObject({ status: "withdrawn", story: null, displayName: null, photoFileId: null, onStoriesPage: false });
    const [file] = await db.select().from(s.files).where(eq(s.files.id, photoId));
    expect(file?.deletedAt).toBeInstanceOf(Date);
    expect((await q.listPublicStories(q.storiesPage(1))).items.map((i) => i.id)).not.toContain(storyId);
  });

  it("links an older story to the /stories page its card moved to", async () => {
    const workers: { actor: StoryActor; storyId: string }[] = [];
    for (let i = 0; i <= 12; i++) {
      const p = await placed();
      const { storyId } = await send(p.actor);
      await approve(storyId!);
      workers.push({ actor: p.actor, storyId: storyId! });
    }
    const oldest = workers[0]!;
    const view = (await worker.getStoryOwnerView(oldest.actor))?.story?.view;
    expect(view?.kind).toBe("stories");
    const page = view?.kind === "stories" ? view.page : 0;
    expect(page).toBeGreaterThanOrEqual(2);
    expect((await q.listPublicStories(q.storiesPage(page))).items.map((i) => i.id)).toContain(oldest.storyId);
    expect((await worker.getStoryOwnerView(workers[12]!.actor))?.story?.view).toEqual({ kind: "stories", page: 1 });
  });

  it("links a story shown only on a trade page to that page, and offers no /stories filter for it", async () => {
    const p = await placed();
    const { storyId } = await send(p.actor);
    const before = await q.countPublicStories({ trade: "welder" });
    await approve(storyId!, { onTradePage: "on", tradeSlug: "welder" });
    expect((await q.storiesForTradePage("welder")).map((i) => i.id)).toContain(storyId);
    expect(await q.countPublicStories({ trade: "welder" })).toBe(before);
    expect((await worker.getStoryOwnerView(p.actor))?.story?.view).toEqual({ kind: "page", path: "/trade-jobs/welder" });
  });

  it("lets the worker change how the name and photo show, and staff remove a photo", async () => {
    const p = await placed();
    const { storyId } = await send(p.actor, { showPhoto: "on" }, { data: png, name: "me.png", type: "image/png" });
    await worker.setStoryChoices(p.actor, schemas.storyChoicesSchema.parse({ via: "checkin", code: p.code, storyId, nameStyle: "initials", showPhoto: "on" }));
    expect(await story(storyId!)).toMatchObject({ nameStyle: "initials", displayName: "K. R. K.", showPhoto: true });
    await svc.removeStoryPhoto(reviewer, storyId!);
    expect(await story(storyId!)).toMatchObject({ photoFileId: null, showPhoto: false });
    await expect(worker.setStoryChoices(p.actor, schemas.storyChoicesSchema.parse({ via: "checkin", code: p.code, storyId, nameStyle: "first_name", showPhoto: "on" }))).rejects.toMatchObject({ code: "photo_missing" });
  });

  it("builds the WhatsApp ask from the latest check-in link, for staff who may see the number", async () => {
    const p = await placed();
    await expect(svc.storyWhatsappHref(reviewer, p.cv.id, "ask")).rejects.toMatchObject({ code: "forbidden" });
    const href = await svc.storyWhatsappHref(manager, p.cv.id, "ask");
    expect(href).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
    expect(decodeURIComponent(href)).toContain(`/checkin/${p.code}/story?lang=en`);
    const access = await db.select().from(s.dataAccessLogs).where(and(eq(s.dataAccessLogs.subjectId, p.cv.id), eq(s.dataAccessLogs.actorUserId, manager.user.id)));
    expect(access).toHaveLength(1);

    await send(p.actor);
    await expect(svc.storyWhatsappHref(manager, p.cv.id, "ask")).rejects.toMatchObject({ code: "invalid_state" });
    await expect(svc.storyWhatsappHref(manager, p.cv.id, "confirm")).rejects.toMatchObject({ code: "invalid_state" });
    const card = await svc.getCvStoryCard(reviewer, p.cv.id);
    expect(card).toMatchObject({ departed: true, hasCheckinLink: true, canContact: false, story: { status: "pending", live: false } });
  });

  it("counts stories per staff tab and hides the CV from staff without candidates.view", async () => {
    const p = await placed();
    const { storyId } = await send(p.actor);
    const counts = await svc.storyCounts(manager);
    expect(counts.pending).toBeGreaterThanOrEqual(1);
    const pending = await svc.listStoriesForStaff(manager, "pending", { page: 1, pageSize: 100, offset: 0 });
    expect(pending.items.map((i) => i.id)).toContain(storyId);
    expect((await svc.getStoryForStaff(manager, storyId!))?.cv?.id).toBe(p.cv.id);
    expect((await svc.getStoryForStaff(reviewer, storyId!))?.cv).toBeNull();
    await expect(svc.storyCounts(viewer)).rejects.toMatchObject({ code: "forbidden" });
  });
});
