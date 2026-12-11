import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type BrowserContext, type Locator, type Page, type Response } from "@playwright/test";

import { dismissConsentBanner, expectVisibleKeyboardFocus, signInAs } from "./admin-ops-helpers";
import { query } from "./d2-family-contacts-helpers";
import { verifyPhoneFor } from "./e3-returning-workers-helpers";
import {
  cleanupStoryData,
  fileRow,
  photoFilesOfCv,
  queuedNotifications,
  restoreSwitch,
  seedStoryWorkers,
  setSwitch,
  storyConsents,
  storyOfCv,
  STORY_PHOTO,
  switchRow,
  whatsappReveals,
  type StorySeed,
} from "./i4-worker-stories-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type A11yOptions } from "./support";
import { confirmDateOfBirth, registerCandidate, waitForAnimations, waitForHydration } from "./talent-helpers";

/**
 * Worker stories with consent (site.worker_stories), desktop only:
 * - A worker abroad opens the story card on their 30-day check-in link (Telugu), writes the story, chooses initials,
 *   adds a photo with "show my photo" and allows it to be shown: it waits for approval; staff are told without the
 *   text or the name.
 * - Staff (Worker reviews, then Worker stories) see it under To approve with "Written in Telugu" and the photo. A
 *   "spelling fix" that rewrites a sentence or changes a number is refused; a real slip is fixed and the first words
 *   are kept. Approved on /stories, the Welder page and the UAE page: the cards show the initials, the month, "own
 *   words" and the spelling note; the photo is served only through the gated route; Success stories links to them.
 * - Switched off: the menu item, the home and check-in cards, the CV card, the band and the page sections are gone,
 *   /stories and /talent/story are not found, but the worker with a story can still remove it.
 * - A People Portal worker (verified phone of a departed CV) writes in English from the menu item; mistakes show next
 *   to the fields. Staff suggest a change (adding a number is refused); the worker is told, sees both versions, agrees,
 *   and the story is on /stories with "Wording agreed with ...".
 * - The worker abroad switches to the first name and the photo off; then removes the story with the confirmation:
 *   text, name and photo are erased, it is off every page, staff are told and see only a short record; the CV page
 *   offers to ask again on WhatsApp (the number reveal is logged).
 * - Staff without candidates.manage are refused; unknown check-in codes, random photo ids and posts from another
 *   site are refused.
 * Test data: two departed CVs (one with a check-in link) and a People Portal account registered here, all removed at
 * the end. The tests run in order in one worker.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const SWITCH = "site.worker_stories";
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
/**
 * Command Centre pages are scanned inside <main>: the shared top bar's notification bell (badge "9+" for busy staff
 * accounts) fails axe's label-content-name-mismatch, which is not this feature's markup.
 */
const MAIN_ONLY: A11yOptions = { include: ["main#main-content"] };
const TYPO_REFUSED = "This changes more than spelling. Use Suggest a change so the worker can agree to it.";

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | "hi" | "te"): Catalogue =>
  JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, "worker-story.json"), "utf8")) as Catalogue;
const en = catalogue("en");
const hi = catalogue("hi");
const te = catalogue("te");
const fill = (text: string | undefined, vars: Record<string, string | number>): string => (text ?? "").replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? `{${key}}`));

/** The worker abroad writes in Telugu: a year (numbers are never "spelling"), a slip ("బాగుందీ") and money in the advice. */
const TE_STORY = {
  story: "నేను 2024 లో వెల్డర్‌గా దుబాయ్ వెళ్ళాను. మొదట్లో వేడి చాలా ఎక్కువగా ఉండేది, కానీ పని బాగుందీ. మా టీమ్ నాకు చాలా సహాయం చేసింది.",
  helped: "ట్రేడ్ టెస్ట్ ప్రాక్టీస్ మరియు ఆఫీస్ వాళ్ళ సలహా.",
  advice: "అన్ని పత్రాలు ముందే సిద్ధం చేసుకోండి. ఉద్యోగం కోసం ఎవరికీ డబ్బు ఇవ్వకండి.",
};
const TE_REWRITTEN = TE_STORY.story.replace("మా టీమ్ నాకు చాలా సహాయం చేసింది.", "కంపెనీ ఇచ్చిన వసతి కూడా బాగానే ఉంది.");
const TE_NUMBER = TE_STORY.story.replace("2024", "2023");
const TE_FIXED = TE_STORY.story.replace("బాగుందీ", "బాగుంది");

/** The People Portal worker writes in English; staff suggest leaving out a third person's name. */
const EN_STORY = {
  story: "I went to Saudi Arabia in 2024 as a pipe fitter. The site work was hard in the first month, but our supervisor Mr Khan was very kind and the team helped me learn fast.",
  helped: "The trade test practice at the Visakhapatnam centre and the training before I travelled.",
  advice: "Keep copies of all your papers and never pay anyone for a job.",
};
const EN_SUGGESTED = EN_STORY.story.replace("our supervisor Mr Khan was", "our supervisor was");
const EN_NUMBER = EN_SUGGESTED.replace("in 2024", "in 2025");

let seed: StorySeed | null = null;
/** The People Portal worker (registered here; their verified phone is the portal CV's number). */
let portal: { context: BrowserContext; page: Page; email: string; userId: string } | null = null;
/** The worker abroad: a browser without an account, the check-in link is the credential. */
let visitor: Page | null = null;
let originalSwitch: { enabled: boolean } | null = null;
let checkinStoryId = "";
let portalStoryId = "";

/** Uncaught browser errors and 5xx responses while a test runs on this page; the returned function stops watching. */
function watchErrors(page: Page): () => string[] {
  const errors: string[] = [];
  const onPageError = (error: Error) => errors.push(`page error: ${error.message}`);
  const onResponse = (response: Response) => {
    if (response.status() >= 500) errors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
  };
  page.on("pageerror", onPageError);
  page.on("response", onResponse);
  return () => {
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
    return errors;
  };
}

const navLink = (page: Page): Locator => page.getByRole("navigation").getByRole("link", { name: "My story", exact: true });
/** The People Portal home card (a section named by its title). */
const homeCard = (page: Page, title: string | undefined): Locator => page.getByRole("region", { name: title, exact: true });
const publicCard = (scope: Page | Locator, id: string): Locator => scope.locator(`#story-${id}`);
const photoPath = (id: string, variant: "thumb" | "md") => `/stories/photo/${id}?variant=${variant}`;

async function expectImageLoaded(image: Locator): Promise<void> {
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { message: "the image loads" }).toBe(true);
}

/** Switched off, public pages show "not found" (a page with a loading screen has already answered 200 by then). */
async function expectPublicNotFound(page: Page, target: string): Promise<void> {
  const response = await page.goto(target);
  expect([200, 404], `${target} status`).toContain(response?.status());
  await expect(page.getByRole("heading", { level: 1, name: "This page is not here" })).toBeVisible();
}

/** Robots meta values of the page. */
const robotsOf = (page: Page): Promise<string[]> => page.locator('meta[name="robots"]').evaluateAll((els) => els.map((el) => el.getAttribute("content") ?? ""));

/** A story sent by a script, not the form: the fields of the form as multipart. */
function storyPost(code: string): Record<string, string> {
  return { via: "checkin", code, story: "This is a story that is long enough to send.", trade: "Welder", locale: "en", nameStyle: "first_name", consentToPublish: "true", lang: "en" };
}

test.describe("worker stories with consent", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: { width: 1440, height: 900 } });
  // In order, in one worker: later tests use the stories of earlier ones, and one test switches the feature off.
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ browser }, testInfo) => {
    test.setTimeout(300_000);
    for (const role of ["admin", "ops", "content"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    for (const key of ["ops.worker_checkins", "portal.talent"]) test.skip((await switchRow(key))?.enabled === false, `${key} is switched off in the local database`);
    originalSwitch = await switchRow(SWITCH);
    if (originalSwitch?.enabled === false) await setSwitch(SWITCH, true);
    seed = await seedStoryWorkers();

    const context = await browser.newContext({ baseURL, viewport: DESKTOP });
    const page = await context.newPage();
    const account = await registerCandidate(page, testInfo, "story");
    await confirmDateOfBirth(page, 30);
    const [user] = await query<{ id: string }>("select id from users where lower(email) = lower($1)", [account.email]);
    portal = { context, page, email: account.email, userId: user!.id };
    await verifyPhoneFor(account.email, seed.portal.phone);

    visitor = await (await browser.newContext({ baseURL, viewport: DESKTOP })).newPage();
  });

  test.afterAll(async () => {
    test.setTimeout(120_000);
    // Back to what it was, also when the switch test stopped half-way.
    await restoreSwitch(SWITCH, originalSwitch);
    await portal?.context.close();
    await visitor?.context().close();
    await cleanupStoryData(seed, portal ? { userId: portal.userId } : null);
  });

  test("a worker abroad writes a story in Telugu from the private check-in link", async () => {
    test.setTimeout(360_000);
    const page = visitor!;
    const cw = seed!.checkin;
    const stop = watchErrors(page);
    const form = page.getByTestId("story-form");
    const firstNameChoice = fill(te["form.nameFirst"], { name: cw.firstName });
    const initialsChoice = fill(te["form.nameInitials"], { initials: cw.initials });
    const photoInput = form.locator('input[type="file"][name="photo"]');

    await test.step("the 30-day check-in page offers the story card", async () => {
      await page.goto(`/checkin/${cw.checkinCode}?lang=te`);
      await dismissConsentBanner(page);
      const card = page.getByTestId("story-checkin-card");
      await expect(card.getByRole("heading", { level: 2 })).toHaveText(te["checkin.title"]!);
      const link = card.getByRole("link", { name: te["checkin.button"] });
      await expect(link).toHaveAttribute("href", `/checkin/${cw.checkinCode}/story?lang=te`);
      await link.click();
      await page.waitForURL((url) => url.pathname === `/checkin/${cw.checkinCode}/story`);
    });

    await test.step("the story page is in Telugu, with the CV's trade and country and both name previews", async () => {
      await expect(page.getByTestId("checkin-story-page")).toHaveAttribute("lang", "te");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(fill(te.hello, { name: cw.firstName }));
      await expect(form.getByRole("textbox", { name: te["form.trade"] })).toHaveValue(cw.trade);
      await expect(form.getByRole("combobox", { name: te["form.country"] })).toHaveValue(cw.countryCode);
      await expect(form.getByRole("combobox", { name: te["form.locale"] })).toHaveValue("te");
      await expect(form.getByRole("radio", { name: firstNameChoice })).toBeChecked();
      await expect(form.getByRole("radio", { name: initialsChoice })).not.toBeChecked();
      // The permission is never ticked for the worker, and the full CV name is never shown.
      await expect(form.getByRole("checkbox", { name: te["form.consent"] })).not.toBeChecked();
      await expect(form).not.toContainText(cw.name);
      await expect(page.getByRole("link", { name: te["checkin.back"] })).toHaveAttribute("href", `/checkin/${cw.checkinCode}?lang=te`);
      expect(await storyOfCv(cw.cvId)).toBeNull();
      await expectNoA11yViolations(page);
    });

    await test.step("keyboard focus is visible, also on the visually hidden photo picker", async () => {
      await expectVisibleKeyboardFocus(page);
      // Leave the name choice with Tab: the next stop is the photo input, whose label shows the focus.
      await form.getByRole("radio", { name: firstNameChoice }).focus();
      await page.keyboard.press("Tab");
      await expect(photoInput).toBeFocused();
      const outlined = await form.locator('label:has(> input[type="file"])').evaluate((el) => {
        const style = getComputedStyle(el);
        return style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
      });
      expect(outlined, "the photo picker shows the keyboard focus").toBe(true);
    });

    await test.step("the worker writes the story, chooses initials and a photo, and allows it to be shown", async () => {
      await waitForHydration(form);
      await form.getByRole("textbox", { name: te["form.story"], exact: true }).fill(TE_STORY.story);
      await expect(form.getByText(fill(te["form.counter"], { count: TE_STORY.story.length, max: 1500 }))).toBeVisible();
      await form.getByRole("textbox", { name: te["form.helped"] }).fill(TE_STORY.helped);
      await form.getByRole("textbox", { name: te["form.advice"] }).fill(TE_STORY.advice);
      await form.getByRole("radio", { name: initialsChoice }).check();
      await photoInput.setInputFiles(STORY_PHOTO);
      await expectImageLoaded(form.getByRole("img", { name: te["form.photoPreviewAlt"] }));
      await form.getByRole("checkbox", { name: te["form.showPhoto"] }).check();
      await form.getByRole("checkbox", { name: te["form.consent"] }).check();
      await form.getByTestId("story-submit").click();
      await expect(page.getByText(te["form.success.title"]!).first()).toBeVisible({ timeout: 60_000 });
    });

    await test.step("the page now shows the story waiting for approval, with the worker's choices", async () => {
      const panel = page.getByTestId("my-story-panel");
      await expect(panel.getByTestId("my-story-status")).toHaveText(te["status.pending"]!, { timeout: 60_000 });
      await expect(panel.locator('p[lang="te"]').first()).toHaveText(TE_STORY.story);
      const choices = panel.getByTestId("story-choices");
      await expect(choices.getByRole("radio", { name: initialsChoice })).toBeChecked();
      await expect(choices.getByRole("checkbox", { name: te["form.showPhoto"] })).toBeChecked();
      await expect(panel.getByTestId("story-withdraw")).toHaveText(te["mine.withdraw.button"]!);
      // One active story per CV: no second form.
      await expect(form).toHaveCount(0);
    });

    await test.step("saved for staff: pending, Telugu, initials, the photo private; staff told without text or name", async () => {
      const row = await storyOfCv(cw.cvId);
      expect(row).toMatchObject({
        status: "pending",
        source: "checkin_link",
        locale: "te",
        name_style: "initials",
        display_name: cw.initials,
        author_user_id: null,
        trade: cw.trade,
        country_code: cw.countryCode,
        story: TE_STORY.story,
        helped: TE_STORY.helped,
        advice: TE_STORY.advice,
        show_photo: true,
        consent_to_publish: true,
        consent_version: "2026-12",
      });
      expect(await fileRow(row!.photo_file_id!)).toMatchObject({ purpose: "worker_story_photo", visibility: "private", deleted_at: null });
      checkinStoryId = row!.id;

      const alerts = await queuedNotifications(`notify-staff:story-received:${row!.id}`);
      expect(alerts, "one staff alert").toHaveLength(1);
      expect(alerts[0]!.type).toBe("notifications.dispatch_staff");
      expect(JSON.parse(alerts[0]!.payload)).toMatchObject({
        event: "story.received",
        permission: "candidates.manage",
        link: "/admin/reviews/stories?tab=pending",
        data: { trade: cw.trade, via: "check-in link" },
      });
      const payload = JSON.stringify(JSON.parse(alerts[0]!.payload));
      for (const secret of [cw.firstName, cw.initials, cw.phone, TE_STORY.story.slice(0, 20), TE_STORY.advice.slice(0, 20)]) expect(payload).not.toContain(secret);
    });

    expect(stop(), "errors while the worker wrote the story").toEqual([]);
  });

  test("staff check the Telugu story, fix spelling only and show it on three pages", async ({ page: admin }) => {
    test.setTimeout(480_000);
    test.skip(!checkinStoryId, "needs the story of the first test");
    const cw = seed!.checkin;
    const id = checkinStoryId;
    const pub = visitor!;
    const stopAdmin = watchErrors(admin);
    const stopPublic = watchErrors(pub);

    await test.step("Worker reviews links to Worker stories, where To approve lists the Telugu story", async () => {
      await signInAs(admin, "admin", "/admin/reviews");
      const link = admin.getByTestId("worker-stories-link");
      await expect(link).toHaveAttribute("href", "/admin/reviews/stories");
      await link.click();
      await admin.waitForURL((url) => url.pathname === "/admin/reviews/stories");
      await expect(admin.getByRole("heading", { level: 1, name: "Worker stories" })).toBeVisible();
      await expect(admin.getByRole("navigation", { name: "Worker story sections" }).getByRole("link", { name: /^To approve/ })).toHaveAttribute("aria-current", "page");
      const card = admin.getByTestId("story-admin-card").filter({ has: admin.locator(`a[href="/admin/reviews/stories/${id}"]`) });
      await expect(card.getByRole("heading", { level: 3 })).toHaveText(cw.initials);
      await expect(card).toContainText("Written in Telugu");
      await expect(card).toContainText("Photo");
      await expect(card).toContainText("Check-in link");
      await expect(card).toContainText("Mentions pay, fees or money");
      await expect(card.locator('p[lang="te"]')).toContainText("2024");
      await expect(card).not.toContainText(cw.name);
      await expectNoA11yViolations(admin, MAIN_ONLY);
      await card.getByRole("link", { name: cw.initials }).click();
      await admin.waitForURL((url) => url.pathname === `/admin/reviews/stories/${id}`);
    });

    await test.step("the story page shows the words, the language, the photo, the warning and the CV", async () => {
      await expect(admin.getByRole("heading", { level: 1 })).toHaveText(cw.initials);
      await expect(admin.getByTestId("story-language")).toHaveText("Written in Telugu");
      await expect(admin.getByTestId("story-text").locator('p[lang="te"]').first()).toHaveText(TE_STORY.story);
      await expect(admin.getByText("Mentions pay, fees or money")).toBeVisible();
      const photo = admin.getByRole("img", { name: `Photo sent by ${cw.initials}` });
      await expect(photo).toHaveAttribute("src", /^\/api\/v1\/files\/[0-9a-f-]{36}\?variant=md$/);
      await expectImageLoaded(photo);
      await expect(admin.getByText("The worker chose to show it.")).toBeVisible();
      await expect(admin.getByRole("link", { name: `${cw.name} (${cw.cvCode})` })).toHaveAttribute("href", `/admin/cv-submissions/${cw.cvId}`);
      await expectNoA11yViolations(admin, MAIN_ONLY);
    });

    await test.step("a 'spelling fix' that rewrites a sentence or changes a number is refused", async () => {
      const form = admin.getByTestId("story-typo-form");
      await waitForHydration(form);
      const story = form.getByRole("textbox", { name: "Story", exact: true });
      const alert = form.getByRole("alert");
      await story.fill(TE_REWRITTEN);
      await form.getByTestId("story-typo-save").click();
      await expect(alert).toHaveText(TYPO_REFUSED, { timeout: 60_000 });
      await expect(alert).toBeFocused();
      await story.fill(TE_NUMBER);
      await expect(form.getByText("Changed words (1)")).toBeVisible();
      await form.getByTestId("story-typo-save").click();
      // The alert takes the focus again once the second answer is in.
      await expect(alert).toBeFocused({ timeout: 60_000 });
      await expect(alert).toHaveText(TYPO_REFUSED);
      expect(await storyOfCv(cw.cvId)).toMatchObject({ story: TE_STORY.story, edit_kind: null, original_text: null });
    });

    await test.step("a slip of the keyboard is fixed and the worker's first words are kept for staff", async () => {
      const form = admin.getByTestId("story-typo-form");
      await form.getByRole("textbox", { name: "Story", exact: true }).fill(TE_FIXED);
      await expect(form.getByText("Changed words (1)")).toBeVisible();
      await form.getByTestId("story-typo-save").click();
      await expect(admin.getByText("Spelling corrected. The card says our office corrected spelling.")).toBeVisible({ timeout: 60_000 });
      await expect(admin.getByRole("heading", { name: "The worker's first words" })).toBeVisible();
      await expect(admin.getByText(/^Spelling corrected by our office on /)).toBeVisible();
      const row = await storyOfCv(cw.cvId);
      expect(row).toMatchObject({ status: "pending", story: TE_FIXED, edit_kind: "typo" });
      expect(row!.original_text).toEqual(TE_STORY);
    });

    await test.step("approved on /stories, the Welder page and the UAE page (the form suggests all three)", async () => {
      const form = admin.getByTestId("story-approve-form");
      await waitForHydration(form);
      await expect(form.getByRole("checkbox", { name: "The Worker stories page (/stories)" })).toBeChecked();
      await expect(form.getByRole("checkbox", { name: "Show it first on that page" })).not.toBeChecked();
      await expect(form.getByRole("checkbox", { name: "A trade page" })).toBeChecked();
      await expect(form.getByRole("combobox", { name: "Trade page" })).toHaveValue("welder");
      await expect(form.getByRole("checkbox", { name: "The country page (UAE)" })).toBeChecked();
      await form.getByTestId("story-approve").click();
      await expect(admin.getByText("Approved. It shows on the pages you ticked.")).toBeVisible({ timeout: 60_000 });
      await expect(admin.getByTestId("story-placement-form")).toBeVisible();
      const row = await storyOfCv(cw.cvId);
      expect(row).toMatchObject({ status: "approved", on_stories_page: true, on_trade_page: true, trade_slug: "welder", on_country_page: true });
      expect(row!.published_at).not.toBeNull();
      // Sent from a check-in link: no account to tell.
      expect(await queuedNotifications(`notify:story-published:${id}`)).toHaveLength(0);
    });

    await test.step("/stories in Telugu shows the card: initials, the month, own words, the spelling note and the photo", async () => {
      const row = await storyOfCv(cw.cvId);
      const month = new Intl.DateTimeFormat("te-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(row!.published_at!);
      await pub.goto("/stories?lang=te");
      await expect(pub.getByTestId("stories-page")).toHaveAttribute("lang", "te");
      await expect(pub.getByRole("heading", { level: 1 })).toHaveText(te["public.title"]!);
      await expect(pub.getByTestId("stories-honesty")).toHaveText(te["public.honesty"]!);
      const card = publicCard(pub, id);
      await expect(card.getByRole("heading", { level: 3 })).toHaveText(cw.initials);
      await expect(card.locator('p[lang="te"]').first()).toHaveText(TE_FIXED);
      await expect(card.locator("time")).toHaveText(fill(te["public.sharedOn"], { date: month }));
      await expect(card).toContainText(fill(te["public.ownWords"], { name: cw.initials }));
      await expect(card.getByTestId("story-edit-note")).toHaveText(te["public.typoNote"]!);
      await expect(card.getByTestId("story-written-in")).toHaveCount(0);
      await expect(card).not.toContainText(cw.name);
      const image = card.getByRole("img", { name: fill(te["public.photoAlt"], { name: cw.initials }) });
      await expect(image).toHaveAttribute("src", photoPath(id, "thumb"));
      await expectImageLoaded(image);
      // Indexed, in three languages, and no review or rating data.
      expect(await robotsOf(pub)).not.toContainEqual(expect.stringContaining("noindex"));
      await expect(pub.locator('link[rel="alternate"][hreflang="hi"]')).toHaveAttribute("href", /\/stories\?lang=hi$/);
      const structured = (await pub.locator('script[type="application/ld+json"]').allTextContents()).join(" ");
      expect(structured).not.toMatch(/Review|AggregateRating|ratingValue/);
      await expectNoA11yViolations(pub);
    });

    await test.step("the photo is served only through the story route, never cached or indexed", async () => {
      for (const variant of ["thumb", "md"] as const) {
        const response = await pub.request.get(photoPath(id, variant));
        expect(response.status(), variant).toBe(200);
        expect(response.headers()["content-type"]).toMatch(/^image\//);
        expect(response.headers()["cache-control"]).toBe("no-cache");
        expect(response.headers()["x-robots-tag"]).toBe("noindex, noimageindex");
      }
      // A visitor cannot open the private file itself.
      const row = await storyOfCv(cw.cvId);
      const direct = await pub.request.get(`/api/v1/files/${row!.photo_file_id}?variant=md`, { maxRedirects: 0 });
      expect(direct.status()).toBeGreaterThanOrEqual(300);
    });

    await test.step("in English the card says it was written in Telugu; filtered lists are not indexed", async () => {
      await pub.goto("/stories?trade=welder");
      await expect(publicCard(pub, id).getByTestId("story-written-in")).toHaveText(fill(en["public.writtenIn"], { language: en["lang.te"]! }));
      expect(await robotsOf(pub)).toContainEqual(expect.stringContaining("noindex"));
    });

    await test.step("the Welder and UAE pages show it; Success stories links to the stories", async () => {
      await pub.goto("/trade-jobs/welder");
      const trade = pub.getByTestId("worker-stories-section");
      await expect(trade.getByRole("heading", { level: 2, name: "Welder workers in their own words" })).toBeVisible();
      await expect(publicCard(trade, id).getByRole("heading", { level: 3 })).toHaveText(cw.initials);
      await expect(trade.getByRole("link", { name: en["public.more"] })).toHaveAttribute("href", "/stories?trade=welder");

      await pub.goto("/jobs-abroad/uae");
      const country = pub.getByTestId("worker-stories-section");
      await expect(country.getByRole("heading", { level: 2, name: "Workers in UAE, in their own words" })).toBeVisible();
      await expect(publicCard(country, id)).toBeVisible();
      await expect(country.getByRole("link", { name: en["public.more"] })).toHaveAttribute("href", "/stories?country=AE");

      await pub.goto("/success-stories");
      const band = pub.getByTestId("worker-stories-band");
      await expect(band.getByRole("heading", { level: 2 })).toHaveText(en["public.band.title"]!);
      await expect(band.getByRole("link", { name: en["public.band.button"] })).toHaveAttribute("href", "/stories");
    });

    expect(stopAdmin(), "staff errors").toEqual([]);
    expect(stopPublic(), "public errors").toEqual([]);
  });

  test("switched off: links, cards and sections are gone, and a worker with a story can still remove it", async ({ page: admin }) => {
    test.setTimeout(480_000);
    test.skip(!checkinStoryId, "needs the story of the first test");
    const cw = seed!.checkin;
    const id = checkinStoryId;
    const worker = portal!.page;
    const pub = visitor!;

    await test.step("switched on: the placed worker is offered it in the People Portal, staff on the CV page", async () => {
      await worker.goto("/talent");
      await expect(navLink(worker)).toHaveAttribute("href", "/talent/story");
      const card = homeCard(worker, en["home.share.title"]);
      await expect(card.getByTestId("story-home-card")).toContainText(en["home.share.text"]!);
      await expect(card.getByRole("link", { name: en["home.share.button"] })).toHaveAttribute("href", "/talent/story");
      await signInAs(admin, "admin", `/admin/cv-submissions/${cw.cvId}`);
      const cvCard = admin.getByTestId("cv-story-card");
      await expect(cvCard).toContainText("On the website");
      await expect(cvCard.getByRole("link", { name: "Open the story" })).toHaveAttribute("href", `/admin/reviews/stories/${id}`);
    });

    await setSwitch(SWITCH, false);
    try {
      await test.step("the People Portal: no menu item, no home card, and the page is not found without a story", async () => {
        await worker.goto("/talent");
        await expect(worker.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(navLink(worker)).toHaveCount(0);
        await expect(worker.getByTestId("story-home-card")).toHaveCount(0);
        // The page has a loading screen, so the response has started (200) by the time it is refused: check what renders.
        const response = await worker.goto("/talent/story");
        expect(response?.status()).toBeLessThan(500);
        await expect(worker.getByTestId("talent-not-found")).toBeVisible();
        await expect(worker.getByTestId("story-form")).toHaveCount(0);
      });

      await test.step("the check-in link: no card, but the worker can still remove the story", async () => {
        await pub.goto(`/checkin/${cw.checkinCode}?lang=en`);
        await expect(pub.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(pub.getByTestId("story-checkin-card")).toHaveCount(0);
        await pub.goto(`/checkin/${cw.checkinCode}/story?lang=en`);
        const panel = pub.getByTestId("my-story-panel");
        await expect(panel.getByTestId("my-story-status")).toHaveText(en["status.approved_hidden"]!);
        await expect(panel.getByTestId("story-withdraw")).toBeVisible();
        await expect(panel.getByTestId("story-choices")).toHaveCount(0);
        await expect(pub.getByTestId("story-form")).toHaveCount(0);
      });

      await test.step("the website: /stories and the photo are not found; no band, no trade or country section", async () => {
        await expectPublicNotFound(pub, "/stories");
        expect((await pub.request.get(photoPath(id, "thumb"))).status()).toBe(404);
        const sent = await pub.request.post("/stories/submit", { headers: { Origin: new URL(baseURL).origin }, multipart: storyPost(cw.checkinCode) });
        expect(sent.status()).toBe(404);
        await pub.goto("/success-stories");
        await expect(pub.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(pub.getByTestId("worker-stories-band")).toHaveCount(0);
        for (const target of ["/trade-jobs/welder", "/jobs-abroad/uae"]) {
          await pub.goto(target);
          await expect(pub.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(pub.getByTestId("worker-stories-section"), target).toHaveCount(0);
          await expect(publicCard(pub, id), target).toHaveCount(0);
        }
      });

      await test.step("the Command Centre: no CV card and no Worker stories button; the list says it is off", async () => {
        await admin.goto(`/admin/cv-submissions/${cw.cvId}`);
        await expect(admin.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(admin.getByTestId("cv-story-card")).toHaveCount(0);
        await admin.goto("/admin/reviews");
        await expect(admin.getByRole("heading", { level: 1, name: "Worker reviews" })).toBeVisible();
        await expect(admin.getByTestId("worker-stories-link")).toHaveCount(0);
        await admin.goto("/admin/reviews/stories?tab=live");
        await expect(admin.getByTestId("feature-off-notice")).toBeVisible();
      });
    } finally {
      await setSwitch(SWITCH, true);
    }

    await test.step("switched back on, everything is back", async () => {
      await pub.goto("/stories");
      await expect(publicCard(pub, id)).toBeVisible();
      await worker.goto("/talent");
      await expect(navLink(worker)).toBeVisible();
      await expect(homeCard(worker, en["home.share.title"])).toBeVisible();
    });
  });

  test("a People Portal worker writes in English; staff suggest a change and the worker agrees", async ({ page: ops }) => {
    test.setTimeout(540_000);
    const pw = seed!.portal;
    const page = portal!.page;
    const stopWorker = watchErrors(page);
    const stopStaff = watchErrors(ops);
    const form = page.getByTestId("story-form");
    const story = form.getByRole("textbox", { name: en["form.story"], exact: true });
    const consent = form.getByRole("checkbox", { name: en["form.consent"] });

    await test.step("the menu item leads to the form, with the CV's trade and country", async () => {
      await page.goto("/talent");
      await navLink(page).click();
      await page.waitForURL((url) => url.pathname === "/talent/story");
      await expect(page.getByRole("heading", { level: 1, name: en["page.title"] })).toBeVisible();
      await expect(form.getByRole("textbox", { name: en["form.trade"] })).toHaveValue(pw.trade);
      await expect(form.getByRole("combobox", { name: en["form.country"] })).toHaveValue(pw.countryCode);
      await expect(form.getByRole("combobox", { name: en["form.locale"] })).toHaveValue("en");
      await expect(form.getByRole("radio", { name: fill(en["form.nameFirst"], { name: pw.firstName }) })).toBeChecked();
      await expect(form).toContainText(en["form.noFees"]!);
      await expectNoA11yViolations(page);
    });

    await test.step("mistakes are shown next to the fields", async () => {
      await waitForHydration(form);
      await story.fill("Too short");
      await form.getByTestId("story-submit").click();
      await expect(form.getByRole("alert")).toContainText(en["error.invalid"]!, { timeout: 60_000 });
      await expect(story).toHaveAttribute("aria-invalid", "true");
      await expect(form.getByText(fill(en["error.story_short"], { min: 20 }))).toBeVisible();
      await expect(consent).toHaveAttribute("aria-invalid", "true");
      await expect(form.getByText(en["error.consent_required"]!)).toBeVisible();
      expect(await storyOfCv(pw.cvId)).toBeNull();
    });

    await test.step("the worker writes in English and sends", async () => {
      await story.fill(EN_STORY.story);
      await form.getByRole("textbox", { name: en["form.helped"] }).fill(EN_STORY.helped);
      await form.getByRole("textbox", { name: en["form.advice"] }).fill(EN_STORY.advice);
      await consent.check();
      await form.getByTestId("story-submit").click();
      await expect(page.getByTestId("my-story-status")).toHaveText(en["status.pending"]!, { timeout: 60_000 });
      const row = await storyOfCv(pw.cvId);
      expect(row).toMatchObject({
        status: "pending",
        source: "talent_portal",
        locale: "en",
        name_style: "first_name",
        display_name: pw.firstName,
        author_user_id: portal!.userId,
        photo_file_id: null,
        show_photo: false,
        story: EN_STORY.story,
      });
      portalStoryId = row!.id;
      // The permission is also in the account's consent record.
      expect(await storyConsents(portal!.userId)).toEqual([{ granted: true, policy_version: "2026-12", context_id: row!.id }]);
    });

    await test.step("staff suggest a change: adding a number is refused, leaving out a name is sent", async () => {
      await signInAs(ops, "ops", `/admin/reviews/stories/${portalStoryId}`);
      await expect(ops.getByRole("heading", { level: 1 })).toHaveText(pw.firstName);
      await expect(ops.getByTestId("story-language")).toHaveText("Written in English");
      const propose = ops.getByTestId("story-propose-form");
      await waitForHydration(propose);
      const text = propose.getByRole("textbox", { name: "Story", exact: true });
      await text.fill(EN_NUMBER);
      await propose.getByTestId("story-propose").click();
      await expect(propose.getByRole("alert")).toHaveText("A suggestion cannot add or change numbers or amounts. Only the worker can write those.", { timeout: 60_000 });
      await text.fill(EN_SUGGESTED);
      await expect(propose.getByText("Changed words (2)")).toBeVisible();
      await expect(propose.getByRole("checkbox", { name: "The Worker stories page (/stories)" })).toBeChecked();
      await expect(propose.getByRole("combobox", { name: "Trade page" })).toHaveValue("pipe-fitter");
      await expect(propose.getByRole("checkbox", { name: "The country page (Saudi Arabia)" })).toBeChecked();
      await propose.getByTestId("story-propose").click();
      await expect(ops.getByText("Suggestion sent. The worker is asked in their account.")).toBeVisible({ timeout: 60_000 });
      await expect(ops.getByTestId("story-proposed").locator('p[lang="en"]').first()).toHaveText(EN_SUGGESTED);
      await expect(ops.getByText("The worker was told in their account.")).toBeVisible();
      await expectNoA11yViolations(ops, MAIN_ONLY);

      const row = await storyOfCv(pw.cvId);
      expect(row).toMatchObject({ status: "awaiting_worker", story: EN_STORY.story });
      expect(row!.proposed_text).toEqual({ ...EN_STORY, story: EN_SUGGESTED });
      const alerts = await queuedNotifications(`notify:story-confirm:${portalStoryId}:`);
      expect(alerts, "one alert to the worker's account").toHaveLength(1);
      expect(alerts[0]!.type).toBe("notifications.dispatch");
      expect(JSON.parse(alerts[0]!.payload)).toMatchObject({ event: "story.confirm_wording", recipients: [{ userId: portal!.userId }], link: "/talent/story" });
      expect(alerts[0]!.payload).not.toContain("Khan");
    });

    await test.step("the worker is asked to check a small change, sees both versions and agrees", async () => {
      await page.goto("/talent");
      const card = homeCard(page, en["home.confirm.title"]);
      await expect(card.getByTestId("story-home-card")).toContainText(en["home.confirm.text"]!);
      await card.getByRole("link", { name: en["home.confirm.button"] }).click();
      await page.waitForURL((url) => url.pathname === "/talent/story");
      await expect(page.getByTestId("my-story-status")).toHaveText(en["status.awaiting_worker"]!);
      const confirm = page.getByTestId("story-confirm");
      await expect(confirm.getByRole("heading", { level: 2 })).toHaveText(en["mine.confirm.title"]!);
      await expect(confirm.getByText(EN_STORY.story, { exact: true })).toBeVisible();
      await expect(confirm.getByText(EN_SUGGESTED, { exact: true })).toBeVisible();
      await expectNoA11yViolations(page);
      await waitForHydration(confirm.locator("form"));
      await confirm.getByTestId("story-confirm-agree").click();
      await expect(page.getByText(en["mine.confirm.agreed"]!)).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId("my-story-status")).toHaveText(en["status.approved_live"]!);
      await expect(confirm).toHaveCount(0);
    });

    await test.step("the story is on /stories with 'Wording agreed with' the worker", async () => {
      const view = page.getByRole("link", { name: en["mine.view"] });
      await expect(view).toHaveAttribute("href", `/stories#story-${portalStoryId}`);
      await view.click();
      await page.waitForURL((url) => url.pathname === "/stories");
      const card = publicCard(page, portalStoryId);
      await expect(card.getByRole("heading", { level: 3 })).toHaveText(pw.firstName);
      await expect(card.locator('p[lang="en"]').first()).toHaveText(EN_SUGGESTED);
      await expect(card.getByTestId("story-edit-note")).toHaveText(fill(en["public.confirmedNote"], { name: pw.firstName }));
      await expect(card.getByRole("img")).toHaveCount(0);
      await expect(card).not.toContainText("Khan");

      const row = await storyOfCv(pw.cvId);
      expect(row).toMatchObject({ status: "approved", story: EN_SUGGESTED, edit_kind: "confirmed", on_stories_page: true, on_trade_page: true, trade_slug: "pipe-fitter", on_country_page: true });
      expect(row!.original_text?.story).toBe(EN_STORY.story);
      expect(row!.published_at).not.toBeNull();
      const published = await queuedNotifications(`notify:story-published:${portalStoryId}`);
      expect(published, "one 'your story is on our website' alert").toHaveLength(1);
      expect(JSON.parse(published[0]!.payload)).toMatchObject({ event: "story.published", recipients: [{ userId: portal!.userId }], link: "/talent/story" });
    });

    expect(stopWorker(), "worker errors").toEqual([]);
    expect(stopStaff(), "staff errors").toEqual([]);
  });

  test("the worker abroad shows the first name instead and switches the photo off", async () => {
    test.setTimeout(300_000);
    test.skip(!checkinStoryId, "needs the story of the first test");
    const cw = seed!.checkin;
    const id = checkinStoryId;
    const page = visitor!;
    const stop = watchErrors(page);
    const firstNameChoice = fill(hi["form.nameFirst"], { name: cw.firstName });
    const initialsChoice = fill(hi["form.nameInitials"], { initials: cw.initials });

    await test.step("the check-in card leads to the story, in Hindi", async () => {
      await page.goto(`/checkin/${cw.checkinCode}?lang=hi`);
      const link = page.getByTestId("story-checkin-card").getByRole("link", { name: hi["checkin.see"] });
      await expect(link).toHaveAttribute("href", `/checkin/${cw.checkinCode}/story?lang=hi`);
      await link.click();
      await page.waitForURL((url) => url.pathname === `/checkin/${cw.checkinCode}/story`);
      await expect(page.getByTestId("checkin-story-page")).toHaveAttribute("lang", "hi");
      const panel = page.getByTestId("my-story-panel");
      await expect(panel.getByTestId("my-story-status")).toHaveText(hi["status.approved_live"]!);
      await expect(panel.getByRole("link", { name: hi["mine.view"] })).toHaveAttribute("href", `/stories?lang=hi#story-${id}`);
    });

    await test.step("the choices are saved at once", async () => {
      const choices = page.getByTestId("story-choices");
      await expect(choices.getByRole("radio", { name: initialsChoice })).toBeChecked();
      await expect(choices.getByRole("checkbox", { name: hi["form.showPhoto"] })).toBeChecked();
      await waitForHydration(choices);
      await choices.getByRole("radio", { name: firstNameChoice }).check();
      await choices.getByRole("checkbox", { name: hi["form.showPhoto"] }).uncheck();
      await choices.getByRole("button", { name: hi["mine.saveChoices"] }).click();
      await expect(page.getByText(hi["mine.saved"]!)).toBeVisible({ timeout: 60_000 });
      // The form keeps the saved choices.
      await expect(choices.getByRole("radio", { name: firstNameChoice })).toBeChecked();
      await expect(choices.getByRole("checkbox", { name: hi["form.showPhoto"] })).not.toBeChecked();
      const row = await storyOfCv(cw.cvId);
      expect(row).toMatchObject({ name_style: "first_name", display_name: cw.firstName, show_photo: false, status: "approved" });
      // The photo is kept (the worker can show it again) but no longer served.
      expect(row!.photo_file_id).not.toBeNull();
    });

    await test.step("the card shows the first name and no photo; the photo route answers not found", async () => {
      await page.goto("/stories");
      const card = publicCard(page, id);
      await expect(card.getByRole("heading", { level: 3 })).toHaveText(cw.firstName);
      await expect(card).toContainText(fill(en["public.ownWords"], { name: cw.firstName }));
      await expect(card.getByRole("img")).toHaveCount(0);
      for (const variant of ["thumb", "md"] as const) expect((await page.request.get(photoPath(id, variant))).status(), variant).toBe(404);
    });

    expect(stop(), "errors while changing the choices").toEqual([]);
  });

  test("the worker abroad removes the story: it is erased, off every page, and staff are told", async ({ page: admin }) => {
    test.setTimeout(420_000);
    test.skip(!checkinStoryId, "needs the story of the first test");
    const cw = seed!.checkin;
    const id = checkinStoryId;
    const page = visitor!;
    const stop = watchErrors(page);

    await test.step("'Remove my story' asks first, saying what is deleted", async () => {
      await page.goto(`/checkin/${cw.checkinCode}/story?lang=hi`);
      const trigger = page.getByTestId("my-story-panel").getByTestId("story-withdraw");
      await expect(trigger).toHaveText(hi["mine.withdraw.button"]!);
      await waitForHydration(trigger);
      await trigger.click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog.getByRole("heading", { name: hi["mine.withdraw.title"] })).toBeVisible();
      await expect(dialog).toContainText(hi["mine.withdraw.body"]!);
      await waitForAnimations(page);
      await expectNoA11yViolations(page);
      await dialog.getByRole("button", { name: hi["mine.withdraw.confirm"] }).click();
      await expect(page.getByText(hi["mine.withdraw.done"]!)).toBeVisible({ timeout: 60_000 });
    });

    await test.step("the page says it is removed and offers a new story", async () => {
      const panel = page.getByTestId("my-story-panel");
      await expect(panel.getByTestId("my-story-status")).toHaveText(hi["status.withdrawn"]!);
      await expect(panel.getByTestId("story-withdraw")).toHaveCount(0);
      await expect(panel.getByTestId("story-choices")).toHaveCount(0);
      // The worker's words are gone from the page (only the form's language names remain).
      await expect(panel.locator("p[lang]")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: hi["page.newStory"] })).toBeVisible();
      await expect(page.getByTestId("story-form")).toBeVisible();
    });

    await test.step("the text, the name and the photo are erased", async () => {
      const row = await storyOfCv(cw.cvId);
      expect(row).toMatchObject({
        id,
        status: "withdrawn",
        story: null,
        helped: null,
        advice: null,
        display_name: null,
        original_text: null,
        proposed_text: null,
        photo_file_id: null,
        show_photo: false,
        consent_to_publish: false,
        on_stories_page: false,
        on_trade_page: false,
        on_country_page: false,
      });
      expect(row!.withdrawn_at).not.toBeNull();
      const photos = await photoFilesOfCv(cw.cvId);
      expect(photos).toHaveLength(1);
      expect(photos[0]!.deleted_at, "the photo file is deleted").not.toBeNull();
    });

    await test.step("it is off /stories, the Welder and UAE pages, and the photo route", async () => {
      await page.goto("/stories");
      await expect(publicCard(page, portalStoryId)).toBeVisible();
      await expect(publicCard(page, id)).toHaveCount(0);
      for (const target of ["/trade-jobs/welder", "/jobs-abroad/uae"]) {
        await page.goto(target);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(publicCard(page, id), target).toHaveCount(0);
      }
      for (const variant of ["thumb", "md"] as const) expect((await page.request.get(photoPath(id, variant))).status(), variant).toBe(404);
    });

    await test.step("staff are told (it had been on the website) and see only a short record", async () => {
      const alerts = await queuedNotifications(`notify-staff:story-withdrawn:${id}`);
      expect(alerts, "one staff alert").toHaveLength(1);
      expect(alerts[0]!.type).toBe("notifications.dispatch_staff");
      expect(JSON.parse(alerts[0]!.payload)).toMatchObject({ event: "story.withdrawn", permission: "candidates.manage", link: "/admin/reviews/stories?tab=closed", data: { trade: cw.trade } });

      await signInAs(admin, "admin", "/admin/reviews/stories?tab=closed");
      const card = admin.getByTestId("story-admin-card").filter({ has: admin.locator(`a[href="/admin/reviews/stories/${id}"]`) });
      await expect(card.getByRole("heading", { level: 3 })).toHaveText("Removed by the worker");
      await expect(card).toContainText("The text, name and photo were deleted when the worker removed the story.");
      await expect(card.locator('[lang="te"]')).toHaveCount(0);
      await expect(card).not.toContainText(cw.initials);
      await card.getByRole("link", { name: "Removed by the worker" }).click();
      await admin.waitForURL((url) => url.pathname === `/admin/reviews/stories/${id}`);
      await expect(admin.getByText("The worker removed this story")).toBeVisible();
      await expect(admin.getByRole("img", { name: /^Photo sent by/ })).toHaveCount(0);
      await expect(admin.getByTestId("story-approve-form")).toHaveCount(0);
    });

    await test.step("the CV page offers to ask again on WhatsApp; the number reveal is logged", async () => {
      await admin.goto(`/admin/cv-submissions/${cw.cvId}`);
      const cvCard = admin.getByTestId("cv-story-card");
      await expect(cvCard).toContainText("Removed by the worker");
      const ask = cvCard.getByTestId("cv-story-ask");
      await expect(ask).toHaveAttribute("href", `/admin/reviews/stories/ask/${cw.cvId}?kind=ask`);
      const before = await whatsappReveals(cw.cvId);
      const response = await admin.request.get(`/admin/reviews/stories/ask/${cw.cvId}?kind=ask`, { maxRedirects: 0 });
      expect([302, 303, 307]).toContain(response.status());
      const location = response.headers()["location"] ?? "";
      expect(location).toMatch(new RegExp(`^https://wa\\.me/${cw.phone.replace(/\D/g, "")}\\?text=`));
      const message = new URL(location).searchParams.get("text") ?? "";
      expect(message).toContain(`/checkin/${cw.checkinCode}/story?lang=en`);
      expect(message).toContain(`Hello ${cw.firstName},`);
      expect(await whatsappReveals(cw.cvId)).toBe(before + 1);
    });

    expect(stop(), "errors while removing the story").toEqual([]);
  });

  test("staff without candidates.manage, unknown links, random photos and other sites are refused", async ({ page: content, browser }) => {
    test.setTimeout(240_000);
    const cw = seed!.checkin;

    await test.step("a Content Manager gets 403 on the stories pages and the WhatsApp route", async () => {
      await signInAs(content, "content", "/admin");
      await expect(content.getByRole("heading", { level: 1 })).toBeVisible();
      const list = await content.goto("/admin/reviews/stories");
      expect(list?.status()).toBe(403);
      await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(content.getByTestId("story-admin-card")).toHaveCount(0);
      if (portalStoryId) {
        const detail = await content.goto(`/admin/reviews/stories/${portalStoryId}`);
        expect(detail?.status()).toBe(403);
        await expect(content.getByText(EN_SUGGESTED)).toHaveCount(0);
      }
      const ask = await content.request.get(`/admin/reviews/stories/ask/${cw.cvId}?kind=ask`, { maxRedirects: 0 });
      expect(ask.status()).toBe(403);
    });

    await test.step("a visitor: unknown check-in codes and photo ids are not found; posts must come from the site", async () => {
      const guest = await (await browser.newContext({ baseURL, viewport: DESKTOP })).newPage();
      const unknown = await guest.goto("/checkin/XXXXXXXXXXXX/story?lang=en");
      expect(unknown?.status()).toBe(404);
      await expect(guest.getByTestId("checkin-story-page")).toHaveCount(0);
      for (const target of [photoPath(randomUUID(), "md"), "/stories/photo/not-a-story"]) expect((await guest.request.get(target)).status(), target).toBe(404);

      const crossSite = await guest.request.post("/stories/submit", { headers: { Origin: "https://example.com" }, multipart: storyPost(cw.checkinCode) });
      expect(crossSite.status()).toBe(403);
      const unknownCode = await guest.request.post("/stories/submit", { headers: { Origin: new URL(baseURL).origin }, multipart: storyPost("XXXXXXXXXXXX") });
      expect(unknownCode.status()).toBe(400);
      expect(await unknownCode.json()).toMatchObject({ ok: false, code: "link_expired" });
      const noAccount = await guest.request.post("/stories/submit", { headers: { Origin: new URL(baseURL).origin }, multipart: { ...storyPost(cw.checkinCode), via: "portal" } });
      expect(noAccount.status()).toBe(401);
      // Nothing was saved by any of them: the worker's only story is the one they removed.
      expect(await storyOfCv(cw.cvId)).toMatchObject({ id: checkinStoryId, status: "withdrawn" });
      await guest.context().close();
    });
  });
});
