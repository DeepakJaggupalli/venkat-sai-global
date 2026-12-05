import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs } from "./admin-ops-helpers";
import { collectErrors, settleForScan } from "./public-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";

/**
 * Practice tests in Hindi and Telugu (site.practice_tests_languages), desktop only:
 * - A Content Manager sees the state of every test in Hindi and Telugu, opens the printable side-by-side review sheet
 *   (right answer marked in both columns, review code, print button) and the page-text sheet. Finance (no
 *   content.view) has no menu item and is refused the pages; a signed-out visitor is sent to sign in.
 * - A visitor who asks for a language that is not checked yet (?lang= or the saved language) gets the English test
 *   with an honest "not yet available" note written in the language asked for, an English canonical and no hreflang
 *   for that language. Odia/Arabic and ?lang=en give English with no note.
 * - When a translation is checked, the test is shown in that language with its own canonical, hreflang alternates,
 *   the "translation checked" note and a share link that opens the same language. That test is data-driven: it is
 *   skipped while no translation has a recorded check (the build wave ships drafts only).
 * - With the switch off the pages are English only (no switch, no notes, no hreflang) and staff see the switched-off
 *   notice while the sheets keep working. The switch is always turned back on.
 *
 * The switch is turned off through the local database with E:\VenkatSaiGlobal-work\tmp\local-flag.mjs (override with
 * E2E_LOCAL_FLAG_SCRIPT; it refuses any database that is not on 127.0.0.1 / localhost).
 */

// The dev server compiles routes on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const FLAG = "site.practice_tests_languages";
const FLAG_SCRIPT = process.env.E2E_LOCAL_FLAG_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-flag.mjs";
const ADMIN_PATH = "/admin/content/practice-tests";
const NAV_ITEM = "Practice test translations";
const QUESTIONS = 12;
const TESTS = 8;
const REVIEW_CODE = /^[0-9A-F]{4}-[0-9A-F]{4}$/;

type Lang = "hi" | "te";
type State = "published" | "draft" | "stale" | "missing";
type Pair = { slug: string; locale: Lang; title: string };

const LANGS: readonly Lang[] = ["hi", "te"];
const LABEL: Record<Lang, string> = { hi: "हिन्दी", te: "తెలుగు" };
/** Text written in the language's own script. */
const SCRIPT: Record<Lang, RegExp> = { hi: /[\u0900-\u097F]/, te: /[\u0C00-\u0C7F]/ };

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | Lang): Catalogue =>
  JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, "practice-tests.json"), "utf8")) as Catalogue;
const EN = catalogue("en");
const fill = (template: string, vars: Record<string, string | number>): string => template.replace(/\{(\w+)\}/g, (all: string, key: string) => (key in vars ? String(vars[key]) : all));
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Filled in by the first test from the admin status table. */
let englishTitle: Record<string, string> = {};
let states: { slug: string; locale: Lang; state: State }[] = [];
let published: Pair | null = null;
let fallback: Pair = { slug: "welder", locale: "te", title: "Welder practice test" };
const publishedIn = (locale: Lang, slug?: string): boolean => states.some((s) => s.locale === locale && s.state === "published" && (!slug || s.slug === slug));

/** "off" stores the switch as off in the local database; "reset" deletes that row, so the default (on) applies again. */
function setFlag(mode: "off" | "reset"): void {
  execFileSync(process.execPath, [FLAG_SCRIPT, mode, FLAG], { stdio: "pipe", timeout: 30_000 });
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** Open a public page (status 200) and answer the cookie banner. */
async function openPublic(page: Page, url: string): Promise<void> {
  const res = await page.goto(url, { timeout: 180_000 });
  expect(res?.status(), url).toBe(200);
  await dismissConsentBanner(page);
}

/** The `lang` that applies to an element (its own or the closest ancestor's). */
async function langOf(locator: Locator): Promise<string | null> {
  return locator.evaluate((el) => el.closest("[lang]")?.getAttribute("lang") ?? null);
}

const canonical = (page: Page): Locator => page.locator('link[rel="canonical"]');
const alternates = (page: Page): Locator => page.locator('link[rel="alternate"][hreflang]');

/** Pick the first option of every question (retried: hydration can lag behind the first paint) and submit. */
async function answerAndSubmit(page: Page): Promise<void> {
  const groups = page.getByTestId("practice-quiz").getByRole("group");
  await expect(groups).toHaveCount(QUESTIONS);
  await expect(async () => {
    for (let i = 0; i < QUESTIONS; i++) await groups.nth(i).getByRole("radio").first().check();
    await expect(page.getByTestId("practice-quiz").getByRole("radio", { checked: true })).toHaveCount(QUESTIONS, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByTestId("practice-submit").click();
  await expect(page.getByTestId("practice-result")).toBeVisible();
  await expect(page.getByTestId("practice-score")).toBeFocused();
  await expect(page.getByTestId("practice-review")).toHaveCount(QUESTIONS);
}

/** The WhatsApp share text (decoded). */
async function shareText(page: Page): Promise<string> {
  const href = (await page.getByTestId("practice-share").getAttribute("href")) ?? "";
  expect(href.startsWith("https://wa.me/?text=")).toBe(true);
  return decodeURIComponent(href.slice("https://wa.me/?text=".length));
}

test.describe("Practice tests in Hindi and Telugu", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("content") || !hasCredentials("finance"), `${missingCredentials("content")} / ${missingCredentials("finance")}`);
  test.use({ viewport: DESKTOP });
  // The first test reads the translation states the others use; the last one switches the feature off site-wide.
  test.describe.configure({ mode: "serial" });

  test("staff see every test's state in Hindi and Telugu; finance and visitors are refused", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    await signInAs(page, "content", ADMIN_PATH);
    await expect(page.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
    await expect(page.getByRole("navigation").getByRole("link", { name: NAV_ITEM }).first()).toBeVisible();
    await expect(page.getByTestId("feature-off-notice")).toHaveCount(0);

    const rows = page.getByTestId("translation-row");
    await expect(rows).toHaveCount(TESTS);
    const cells = page.getByTestId("translation-status");
    await expect(cells).toHaveCount(TESTS * LANGS.length);

    englishTitle = {};
    for (let i = 0; i < TESTS; i++) {
      const row = rows.nth(i);
      const slug = (await row.getByTestId("translation-status").first().getAttribute("data-slug")) ?? "";
      englishTitle[slug] = ((await row.getByRole("rowheader").textContent()) ?? "").trim();
    }
    states = [];
    for (let i = 0; i < TESTS * LANGS.length; i++) {
      const cell = cells.nth(i);
      const slug = (await cell.getAttribute("data-slug")) ?? "";
      const locale = (await cell.getAttribute("data-locale")) as Lang;
      const state = (await cell.getAttribute("data-state")) as State;
      expect(["published", "draft", "stale", "missing"], `${slug}/${locale}`).toContain(state);
      expect(LANGS).toContain(locale);
      states.push({ slug, locale, state });
      // Each cell links to its own sheet, named for screen readers.
      await expect(cell.getByRole("link")).toHaveAttribute("href", `${ADMIN_PATH}/${slug}?lang=${locale}`);
      await expect(cell.getByRole("link")).toHaveAccessibleName(new RegExp(`for ${escapeRe(englishTitle[slug] ?? "")} in (Hindi|Telugu)$`));
    }
    expect(Object.keys(englishTitle)).toContain("welder");

    const live = states.find((s) => s.state === "published");
    published = live ? { ...live, title: englishTitle[live.slug] ?? "" } : null;
    // Prefer welder in Telugu (the review sheet below is welder too); any pair that is not live will do.
    const notLive = states.find((s) => s.slug === "welder" && s.locale === "te" && s.state !== "published") ?? states.find((s) => s.state !== "published");
    expect(notLive, "at least one test and language is not live").toBeTruthy();
    fallback = { slug: notLive!.slug, locale: notLive!.locale, title: englishTitle[notLive!.slug] ?? "" };

    await expect(page.getByTestId("page-text-link")).toHaveCount(2);
    await expect(page.getByTestId("page-text-link").first()).toHaveAttribute("href", `${ADMIN_PATH}/page-text?lang=hi`);
    await expect(page.getByRole("heading", { name: "How to check a translation" })).toBeVisible();
    await expect(page.locator("ol").filter({ hasText: "Open a test's sheet below" }).getByRole("listitem")).toHaveCount(4);

    await settleForScan(page);
    await expectNoA11yViolations(page);

    await test.step("Finance has no menu item and is refused every page", async () => {
      const finance = await pageAs(browser, baseURL, "finance", "/admin");
      await expect(finance.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
      await expect(finance.getByRole("navigation").getByRole("link", { name: NAV_ITEM })).toHaveCount(0);
      for (const url of [ADMIN_PATH, `${ADMIN_PATH}/welder?lang=te`, `${ADMIN_PATH}/page-text?lang=hi`]) {
        // The /admin/content loading skeleton streams before the page checks the permission, so the refusal is the
        // friendly "no access" page inside the Command Centre (status 200 or 403), as on every /admin/content page.
        const status = (await finance.goto(url))?.status() ?? 0;
        expect([200, 403], url).toContain(status);
        await expect(finance.getByRole("heading", { level: 1, name: /don.t have access to this page/i }), url).toBeVisible();
        await expect(finance.getByTestId("translation-status")).toHaveCount(0);
        await expect(finance.getByTestId("review-sheet-question")).toHaveCount(0);
        await expect(finance.getByTestId("page-text-row")).toHaveCount(0);
      }
      await finance.context().close();
    });

    await test.step("a signed-out visitor is sent to sign in", async () => {
      const context = await browser.newContext({ baseURL, viewport: DESKTOP });
      const visitor = await context.newPage();
      await visitor.goto(`${ADMIN_PATH}/welder?lang=te`);
      await expect(visitor).toHaveURL(/\/sign-in/);
      await expect(visitor.getByTestId("review-sheet-question")).toHaveCount(0);
      await context.close();
    });
  });

  test("the review sheet puts the English and Telugu side by side with the right answer marked in both", async ({ page }) => {
    test.setTimeout(300_000);
    const welderTe = states.find((s) => s.slug === "welder" && s.locale === "te");
    test.skip(welderTe?.state === "missing", "No Telugu welder translation file");
    await signInAs(page, "content", `${ADMIN_PATH}/welder?lang=te`);
    await expect(page.getByRole("heading", { level: 1, name: "Welder practice test: Telugu" })).toBeVisible();

    const code = page.getByTestId("review-code");
    await expect(code).toHaveText(REVIEW_CODE);
    const reviewCode = ((await code.textContent()) ?? "").trim();
    await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
    if (welderTe?.state !== "published") await expect(page.getByRole("link", { name: "View on the website" })).toHaveCount(0);

    const sheet = page.locator("#practice-review-sheet");
    await expect(sheet.getByRole("heading", { level: 2 })).toHaveText(`Welder practice test: Telugu (${LABEL.te})`);
    // The signature line repeats the code the reviewer signs.
    await expect(sheet).toContainText(`the review code on this sheet is ${reviewCode}.`);
    await expect(sheet.getByRole("table").first().locator('td[lang="te"]')).toHaveCount(6);

    const rows = sheet.getByTestId("review-sheet-question");
    await expect(rows).toHaveCount(QUESTIONS);
    for (let i = 0; i < QUESTIONS; i++) {
      const cells = rows.nth(i).locator("td");
      await expect(cells).toHaveCount(2);
      await expect(cells.nth(0)).toHaveAttribute("lang", "en");
      await expect(cells.nth(1)).toHaveAttribute("lang", "te");
      await expect(cells.nth(1)).toHaveText(SCRIPT.te);
      // Exactly one option is marked right, in both columns.
      await expect(cells.nth(0).getByText("Right answer", { exact: true })).toHaveCount(1);
      await expect(cells.nth(1).getByText("Right answer", { exact: true })).toHaveCount(1);
      await expect(cells.nth(1).getByRole("listitem")).toHaveCount(4);
    }
    // Welding terms (MIG, TIG, SMAW, 6G...) are listed for the reviewer to keep in English letters.
    await expect(sheet.getByText("Kept in English letters:").first()).toBeVisible();

    // Hindi / Telugu tabs.
    await expect(page.getByRole("link", { name: "Hindi", exact: true })).toHaveAttribute("href", `${ADMIN_PATH}/welder?lang=hi`);

    await settleForScan(page);
    await expectNoA11yViolations(page);

    await test.step("an unknown language or test is page not found", async () => {
      // Streamed under the /admin/content loading skeleton, so the status can be 200: the not-found view is the check.
      for (const url of [`${ADMIN_PATH}/welder?lang=or`, `${ADMIN_PATH}/no-such-test?lang=te`]) {
        expect([200, 404], url).toContain((await page.goto(url))?.status() ?? 0);
        await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that page" }), url).toBeVisible();
        await expect(page.getByTestId("review-sheet-question"), url).toHaveCount(0);
      }
    });

    await test.step("the page-text sheet lists the 'Practice only' note first", async () => {
      expect((await page.goto(`${ADMIN_PATH}/page-text?lang=te`))?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: "Practice test page text: Telugu" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
      const rows = page.getByTestId("page-text-row");
      await expect(rows).toHaveCount(Object.keys(EN).length);
      const first = rows.first();
      await expect(first).toHaveAttribute("data-key", "note.title");
      await expect(first.locator("td").first()).toHaveText(EN["note.title"]);
      await expect(first.locator("td").nth(1)).toHaveAttribute("lang", "te");
      await expect(first.locator("td").nth(1)).toHaveText(catalogue("te")["note.title"]);
      await expect(page.getByTestId("page-text-untranslated")).toBeVisible();
      await settleForScan(page);
      await expectNoA11yViolations(page);
    });
  });

  test("a language that is not checked yet: the English test with an honest note in that language", async ({ page }) => {
    test.setTimeout(300_000);
    const { slug, locale, title } = fallback;
    const errors = collectErrors(page);
    await openPublic(page, `/practice-tests/${slug}?lang=${locale}`);

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(title);
    expect(await langOf(h1)).toBe("en");
    const missing = page.getByTestId("practice-language-missing");
    await expect(missing).toBeVisible();
    await expect(missing).toHaveAttribute("lang", locale);
    await expect(missing).toHaveText(fill(catalogue(locale)["language.notAvailable"], { language: LABEL[locale] }));
    await expect(page.getByTestId("practice-translation-note")).toHaveCount(0);
    await expect(page.getByTestId("practice-only-note")).toContainText(EN["note.title"]);

    // SEO: the canonical is the English URL and no alternate names the language asked for.
    await expect(canonical(page)).toHaveAttribute("href", new RegExp(`/practice-tests/${slug}$`));
    await expect(page.locator(`link[rel="alternate"][hreflang="${locale}"]`)).toHaveCount(0);
    if (!publishedIn("hi", slug) && !publishedIn("te", slug)) {
      await expect(alternates(page)).toHaveCount(0);
      // Only English exists for this test, so there is nothing to switch to.
      await expect(page.getByTestId("language-switch")).toHaveCount(0);
    }

    // The language asked for carries on to the other pages, so a later checked translation picks it up.
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: EN["breadcrumb.tests"] })).toHaveAttribute(
      "href",
      `/practice-tests?lang=${locale}`,
    );
    const others = page.getByTestId("practice-other-tests").getByRole("link");
    await expect(others).toHaveCount(TESTS - 1);
    for (const href of await others.evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""))) expect(href).toMatch(new RegExp(`^/practice-tests/[a-z-]+\\?lang=${locale}$`));

    await settleForScan(page);
    await expectNoA11yViolations(page);

    // The quiz is the English one: English score and a share link that opens the English page.
    await answerAndSubmit(page);
    await expect(page.getByTestId("practice-score")).toHaveText(new RegExp(`^You scored \\d+ out of ${QUESTIONS}$`));
    const text = await shareText(page);
    expect(text).toContain(`on the ${title} at Venkat Sai Global.`);
    expect(text).toMatch(new RegExp(`https?://\\S+/practice-tests/${slug}$`));
    await page.getByTestId("practice-retry").click();
    await expect(page.getByTestId("practice-quiz").getByRole("heading", { level: 2, name: EN["quiz.heading"] })).toBeFocused();

    await test.step("the index in that language", async () => {
      test.skip(publishedIn(locale), "A test is checked in this language, so the index is translated");
      await openPublic(page, `/practice-tests?lang=${locale}`);
      await expect(page.getByRole("heading", { level: 1, name: EN["index.title"] })).toBeVisible();
      const note = page.getByTestId("practice-language-missing");
      await expect(note).toHaveAttribute("lang", locale);
      await expect(note).toHaveText(fill(catalogue(locale)["language.indexNotAvailable"], { language: LABEL[locale] }));
      await expect(canonical(page)).toHaveAttribute("href", /\/practice-tests$/);
      await expect(page.getByTestId("practice-english-only")).toHaveCount(0);
      const cards = page.getByTestId("practice-test-list").getByRole("listitem");
      await expect(cards).toHaveCount(TESTS);
      await expect(cards.filter({ hasText: title }).getByRole("link")).toHaveAttribute("href", `/practice-tests/${slug}?lang=${locale}`);
      await settleForScan(page);
      await expectNoA11yViolations(page);
    });

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("a checked translation is shown in its language with its own canonical, hreflang and share link", async ({ page, context, baseURL }) => {
    test.skip(!published, "no checked translation yet");
    test.setTimeout(300_000);
    const { slug, locale } = published!;
    const t = catalogue(locale);
    const errors = collectErrors(page);
    await openPublic(page, `/practice-tests/${slug}?lang=${locale}`);

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(SCRIPT[locale]);
    expect(await langOf(h1)).toBe(locale);
    const translatedTitle = ((await h1.textContent()) ?? "").trim();
    await expect(page.getByTestId("practice-language-missing")).toHaveCount(0);

    await expect(canonical(page)).toHaveAttribute("href", new RegExp(`/practice-tests/${slug}\\?lang=${locale}$`));
    for (const hreflang of ["en", locale, "x-default"]) await expect(page.locator(`link[rel="alternate"][hreflang="${hreflang}"]`)).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute("href", new RegExp(`/practice-tests/${slug}$`));

    const languages = page.getByTestId("language-switch");
    await expect(languages.getByRole("link", { name: LABEL[locale] })).toHaveAttribute("aria-current", "true");
    await expect(languages.getByRole("link", { name: "English" })).toHaveAttribute("href", `/practice-tests/${slug}?lang=en`);

    const note = page.getByTestId("practice-translation-note");
    await expect(note).toBeVisible();
    await expect(note.getByRole("link", { name: t["language.readEnglish"] })).toHaveAttribute("href", `/practice-tests/${slug}?lang=en`);
    await expect(page.getByTestId("practice-only-note")).toContainText(t["note.title"]);
    await expect(page.getByTestId("practice-quiz")).toHaveAccessibleName(translatedTitle);

    await settleForScan(page);
    await expectNoA11yViolations(page);

    await answerAndSubmit(page);
    await expect(page.getByTestId("practice-score")).toHaveText(
      new RegExp(`^${escapeRe(t["quiz.score"]).replace("\\{correct\\}", "\\d+").replace("\\{total\\}", String(QUESTIONS))}$`),
    );
    const text = await shareText(page);
    expect(text).toContain(`?lang=${locale}`);
    expect(text).toContain(translatedTitle);
    await settleForScan(page);
    await expectNoA11yViolations(page);

    await page.getByTestId("practice-retry").click();
    await expect(page.getByTestId("practice-progress")).toHaveText(fill(t["quiz.progress"], { answered: 0, total: QUESTIONS }));
    await expect(page.getByTestId("practice-quiz").getByRole("heading", { level: 2, name: t["quiz.heading"] })).toBeFocused();

    await test.step("the saved language opens the index in that language", async () => {
      await context.addCookies([{ name: "vsg_locale", value: locale, url: baseURL ?? page.url() }]);
      await openPublic(page, "/practice-tests");
      await expect(page.getByRole("heading", { level: 1, name: t["index.title"] })).toBeVisible();
      await expect(page.getByTestId("practice-language-missing")).toHaveCount(0);
      const card = page.getByTestId("practice-test-list").getByRole("listitem").filter({ has: page.locator(`a[href="/practice-tests/${slug}"]`) });
      await expect(card.getByRole("heading", { level: 3 })).toHaveText(translatedTitle);
      await expect(card.getByTestId("practice-english-only")).toHaveCount(0);
    });

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("the saved language without ?lang=, and ?lang=en or Arabic overriding it", async ({ page, context, baseURL }) => {
    test.setTimeout(300_000);
    const { slug, locale, title } = fallback;
    await context.addCookies([{ name: "vsg_locale", value: locale, url: baseURL ?? "http://127.0.0.1" }]);

    await test.step("no ?lang=: the saved language is asked for, and the links stay bare", async () => {
      await openPublic(page, `/practice-tests/${slug}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect(page.getByTestId("practice-language-missing")).toHaveAttribute("lang", locale);
      await expect(canonical(page)).toHaveAttribute("href", new RegExp(`/practice-tests/${slug}$`));
      await expect(page.getByTestId("practice-other-tests").getByRole("link").first()).toHaveAttribute("href", /^\/practice-tests\/[a-z-]+$/);
    });

    await test.step("?lang=en is English, with the bare canonical and no note", async () => {
      await openPublic(page, "/practice-tests/welder?lang=en");
      const h1 = page.getByRole("heading", { level: 1, name: "Welder practice test" });
      await expect(h1).toBeVisible();
      expect(await langOf(h1)).toBe("en");
      await expect(canonical(page)).toHaveAttribute("href", /\/practice-tests\/welder$/);
      await expect(page.getByTestId("practice-language-missing")).toHaveCount(0);
      await expect(page.getByTestId("practice-translation-note")).toHaveCount(0);
    });

    await test.step("?lang=ar (no practice tests in Arabic) is English and does not fall back to the saved language", async () => {
      await openPublic(page, `/practice-tests/${slug}?lang=ar`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect(page.getByTestId("practice-language-missing")).toHaveCount(0);
      await expect(canonical(page)).toHaveAttribute("href", new RegExp(`/practice-tests/${slug}$`));
      expect(await langOf(page.getByRole("heading", { level: 1 }))).toBe("en");
    });
  });

  test("switched off: English only with no switch, notes or hreflang; staff see the notice; back on: the note returns", async ({ page, browser, baseURL }) => {
    test.skip(!existsSync(FLAG_SCRIPT), `Needs ${FLAG_SCRIPT} (set E2E_LOCAL_FLAG_SCRIPT)`);
    test.setTimeout(300_000);
    const { slug, locale, title } = fallback;
    const staff = await pageAs(browser, baseURL, "content", ADMIN_PATH);
    setFlag("off");
    try {
      for (const url of [`/practice-tests/${slug}?lang=${locale}`, `/practice-tests/welder?lang=te`, `/practice-tests?lang=${locale}`]) {
        await openPublic(page, url);
        const h1 = page.getByRole("heading", { level: 1 });
        await expect(h1, url).toHaveText(url.startsWith("/practice-tests?") ? EN["index.title"] : url.includes("/welder?") ? "Welder practice test" : title);
        expect(await langOf(h1), url).toBe("en");
        await expect(page.getByTestId("language-switch"), url).toHaveCount(0);
        await expect(page.getByTestId("practice-language-missing"), url).toHaveCount(0);
        await expect(page.getByTestId("practice-translation-note"), url).toHaveCount(0);
        await expect(alternates(page), url).toHaveCount(0);
        await expect(canonical(page), url).toHaveAttribute("href", /\/practice-tests(\/[a-z-]+)?$/);
      }
      // ?lang= is ignored, so the links carry no language either.
      await expect(page.getByTestId("practice-test-list").getByRole("link").first()).toHaveAttribute("href", "/practice-tests/site-safety");

      await staff.goto(ADMIN_PATH);
      await expect(staff.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
      const notice = staff.getByTestId("feature-off-notice");
      await expect(notice).toHaveCount(1);
      await expect(notice).toContainText("Practice tests in Hindi and Telugu (checked translations only) is switched off.");
      await expect(staff.getByTestId("translation-status")).toHaveCount(TESTS * LANGS.length);
      // The office can still check translations before turning languages on.
      await staff.goto(`${ADMIN_PATH}/welder?lang=te`);
      await expect(staff.getByTestId("feature-off-notice")).toBeVisible();
      await expect(staff.getByTestId("review-sheet-question")).toHaveCount(QUESTIONS);
      await expect(staff.getByRole("link", { name: "View on the website" })).toHaveCount(0);
    } finally {
      setFlag("reset");
    }

    await openPublic(page, `/practice-tests/${slug}?lang=${locale}`);
    await expect(page.getByTestId("practice-language-missing")).toHaveAttribute("lang", locale);
    await staff.goto(ADMIN_PATH);
    await expect(staff.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
    await expect(staff.getByTestId("feature-off-notice")).toHaveCount(0);
    await staff.context().close();
  });
});
