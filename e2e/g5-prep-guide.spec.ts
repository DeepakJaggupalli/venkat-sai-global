import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

import { dismissConsentBanner, openDialog, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { collectErrors, settleForScan } from "./public-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";

/**
 * Interview and trade test guide (site.prep_guide, site.prep_guide_languages), desktop only:
 * - A Content Manager sees whether the guide is live in Hindi and Telugu and opens the printable side-by-side review
 *   sheet (review code, "What you never pay for" first). Finance (no content.view) has no menu item and is refused;
 *   a signed-out visitor is sent to sign in.
 * - A visitor reads the English guide at /prepare: nine sections, official sources, links to the related pages, SEO
 *   (canonical, JSON-LD) and an "On this page" list. On paper only the guide prints, with tick boxes and source
 *   addresses.
 * - A language that is not checked yet (?lang= or the saved language) gets the English guide with a short note in that
 *   language. A checked language is shown in that language (data-driven: skipped while both are drafts).
 * - /book, the confirmation and entry pass of an interview day (not of a training date), the trade pages, the footer
 *   and the sitemap link to the guide.
 * - With the languages switch off the guide is English only; with the guide switch off /prepare is "page not found",
 *   every link to it is gone and staff see the switched-off notice. Both switches are always turned back on.
 *
 * Switches are turned off through the local database with E:\VenkatSaiGlobal-work\tmp\local-flag.mjs (override with
 * E2E_LOCAL_FLAG_SCRIPT; it refuses any database that is not on 127.0.0.1 / localhost).
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const PATH = "/prepare";
const ADMIN_PATH = "/admin/content/prep-guide";
const NAV_ITEM = "Interview guide translations";
const FLAG_GUIDE = "site.prep_guide";
const FLAG_LANGUAGES = "site.prep_guide_languages";
const FLAG_SCRIPT = process.env.E2E_LOCAL_FLAG_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-flag.mjs";
const REVIEW_CODE = /^[0-9A-F]{4}-[0-9A-F]{4}$/;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const H1 = "Get ready for your interview and trade test";
/** The English section headings, in page order, with their anchor ids. */
const SECTIONS: readonly [id: string, heading: string][] = [
  ["how-it-works", "How it works at Venkat Sai"],
  ["interview", "The employer's interview"],
  ["trade-test", "The trade test"],
  ["bring", "What to bring"],
  ["checks", "What employers usually check"],
  ["safety", "Safety basics to know"],
  ["answers", "Answering common questions honestly"],
  ["never-pay", "What you never pay for"],
  ["after", "After the interview and test"],
];
const CHECKLIST_ITEMS = 8;
/** Pages the guide links to (each follows its own switch; all are on in the seeded database). */
const LINKED_PATHS = ["/verify-staff", "/safe-recruitment", "/practice-tests", "/practice-tests/site-safety", "/book", "/before-you-fly", "/arabic-for-work"];

type Lang = "hi" | "te";
type State = "published" | "draft" | "stale" | "missing";
const LANGS: readonly Lang[] = ["hi", "te"];
const LABEL: Record<Lang, string> = { hi: "हिन्दी", te: "తెలుగు" };
const ENGLISH_NAME: Record<Lang, string> = { hi: "Hindi", te: "Telugu" };
/** Text written in the language's own script. */
const SCRIPT: Record<Lang, RegExp> = { hi: /[\u0900-\u097F]/, te: /[\u0C00-\u0C7F]/ };

/** Filled in by the first test from the admin status list. */
let states: Partial<Record<Lang, State>> = {};
const published = (): Lang[] => LANGS.filter((l) => states[l] === "published");
/** A language that is not live: Telugu unless only Hindi is a draft. */
const notLive = (): Lang | undefined => (["te", "hi"] as const).find((l) => states[l] !== "published");

/** "off" stores the switches as off in the local database; "reset" deletes those rows, so the default (on) applies. */
function setFlags(mode: "off" | "reset", ...keys: string[]): void {
  execFileSync(process.execPath, [FLAG_SCRIPT, mode, ...keys], { stdio: "pipe", timeout: 30_000 });
}

/** A page in its own browser context (separate cookies) at the desktop size, signed in when a role is given. */
async function newPage(browser: Browser, baseURL: string | undefined, role?: Role, returnTo = "/admin"): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  if (role) await signInAs(page, role, returnTo);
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

const guide = (page: Page): Locator => page.locator("#prepare");
const canonical = (page: Page): Locator => page.locator('link[rel="canonical"]');
const alternates = (page: Page): Locator => page.locator('link[rel="alternate"][hreflang]');
const contents = (page: Page): Locator => page.getByRole("navigation", { name: "On this page" });
const footerLink = (page: Page): Locator => page.getByRole("contentinfo").getByTestId("footer-prep-guide");
/** The Command Centre menu item (not the breadcrumb, which names the current page too). */
const adminNavItem = (page: Page): Locator => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: NAV_ITEM });

/** YYYY-MM-DD `days` from now (a few days ahead is in the future at the venue whatever the runner's time zone). */
function dateAhead(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** A valid Indian mobile number, different for each person and run. */
function mobile(i: number): string {
  return `97${String((Date.now() + i * 7919) % 100_000_000).padStart(8, "0")}`;
}

type Slot = { id: string; code: string };

/** Staff open a new date of the given type (signed in as admin); returns its id and public code. */
async function createSlot(page: Page, kind: "Interview day" | "Training", title: string): Promise<Slot> {
  await page.goto("/admin/bookings/new", { timeout: 180_000 });
  await expect(page.getByRole("heading", { level: 1, name: "New trade test or training date" })).toBeVisible();
  // The type's own fields appear once the page is hydrated and the type is switched.
  const typeField = kind === "Interview day" ? page.getByLabel("Employer") : page.getByLabel("Course");
  await expect(async () => {
    await page.getByRole("radio", { name: kind }).check();
    await expect(typeField).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  // Exact: the "Trade test" type is labelled "Trade" too.
  await page.getByRole("textbox", { name: "Trade", exact: true }).fill(kind === "Training" ? "Scaffolder" : "Pipe welder 6G");
  await page.getByLabel(/^Date/).fill(dateAhead(14));
  await page.getByLabel("Start time").fill("09:30");
  await page.getByLabel("End time").fill("13:00");
  await page.getByLabel("Seats").fill("10");
  await page.getByRole("button", { name: "Open for booking" }).click();
  await page.waitForURL(new RegExp(`/admin/bookings/${UUID}\\?created=1$`), { timeout: 60_000 });
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;
  const code = ((await page.getByText(/^VSG-SLT-\d{4,10}$/).first().textContent()) ?? "").trim();
  expect(code).toMatch(/^VSG-SLT-\d{4,10}$/);
  return { id, code };
}

/** A signed-out visitor books one seat on /book/<code> and sees the confirmation. */
async function bookAsVisitor(visitor: Page, code: string, name: string, phone: string): Promise<Locator> {
  await openPublic(visitor, `/book/${code}`);
  const form = visitor.getByTestId("book-form");
  await expect(form).toBeVisible();
  await form.getByLabel("Full name").fill(name);
  await form.getByLabel("Mobile / WhatsApp number").fill(phone);
  await form.getByRole("checkbox", { name: /I agree that Venkat Sai Global may call or WhatsApp me/ }).check();
  await form.getByRole("button", { name: "Book my seat" }).click();
  const confirmation = visitor.getByTestId("book-confirmation");
  await expect(confirmation).toBeVisible({ timeout: 60_000 });
  await expect(confirmation.getByTestId("booking-code")).toHaveText(/^VSG-BKG-\d{4,10}$/);
  return confirmation;
}

/** Cancel a date from its admin page (it also leaves /book). */
async function cancelSlot(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/bookings/${id}`, { timeout: 180_000 });
  await openDialog(page, page.getByTestId("slot-cancel"));
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("E2E test date, no longer needed.");
  await dialog.getByRole("button", { name: "Cancel this date" }).click();
  await expect(page.getByTestId("people-to-inform")).toBeVisible();
}

test.describe("Interview and trade test guide", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("content") || !hasCredentials("finance") || !hasCredentials("admin"), `${missingCredentials("content")} / ${missingCredentials("finance")} / ${missingCredentials("admin")}`);
  test.use({ viewport: DESKTOP });
  // The first test reads the translation states the others use; the last one switches the guide off site-wide.
  test.describe.configure({ mode: "serial" });

  test.afterAll(() => {
    if (existsSync(FLAG_SCRIPT)) setFlags("reset", FLAG_GUIDE, FLAG_LANGUAGES);
  });

  test("staff see whether the guide is live in Hindi and Telugu and print the review sheet; finance and visitors are refused", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    await signInAs(page, "content", ADMIN_PATH);
    await expect(page.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
    await expect(adminNavItem(page).first()).toBeVisible();
    await expect(page.getByTestId("feature-off-notice")).toHaveCount(0);

    const rows = page.getByTestId("prep-translation-status");
    await expect(rows).toHaveCount(LANGS.length);
    states = {};
    for (let i = 0; i < LANGS.length; i++) {
      const row = rows.nth(i);
      const locale = (await row.getAttribute("data-locale")) as Lang;
      const state = (await row.getAttribute("data-state")) as State;
      expect(LANGS).toContain(locale);
      expect(["published", "draft", "stale", "missing"], locale).toContain(state);
      states[locale] = state;
      await expect(row.getByRole("link")).toHaveAttribute("href", `${ADMIN_PATH}?lang=${locale}`);
      await expect(row.getByRole("link")).toHaveAccessibleName(`Review sheet in ${ENGLISH_NAME[locale]}`);
    }
    expect(Object.keys(states).sort()).toEqual(["hi", "te"]);

    // Telugu by default: English and Telugu side by side, the review code and a print button.
    const sheet = page.getByTestId("prep-review-sheet");
    await expect(sheet.getByRole("heading", { level: 2 })).toHaveText(`Interview and trade test guide: Telugu (${LABEL.te})`);
    await expect(sheet.getByRole("columnheader", { name: "English", exact: true })).toBeVisible();
    await expect(sheet.getByRole("columnheader", { name: `Telugu (${LABEL.te})` })).toBeVisible();
    await expect(page.getByRole("button", { name: "Print the review sheet" })).toBeVisible();
    if (states.te !== "missing") {
      const code = sheet.getByTestId("review-code");
      await expect(code).toHaveText(REVIEW_CODE);
      await expect(sheet).toContainText(`the review code on this sheet is ${((await code.textContent()) ?? "").trim()}.`);
    }
    if (states.te !== "published") await expect(page.getByRole("link", { name: "View on the website" })).toHaveCount(0);
    const sheetRows = sheet.getByTestId("prep-sheet-row");
    expect(await sheetRows.count()).toBeGreaterThan(50);
    // What workers never pay for is checked first.
    await expect(sheetRows.first()).toHaveAttribute("data-key", /^sections\.never-pay\./);
    await expect(sheetRows.first().locator("td").first()).toHaveAttribute("lang", "en");
    if (states.te !== "missing") {
      await expect(sheetRows.first().locator("td").nth(1)).toHaveAttribute("lang", "te");
      await expect(sheetRows.first().locator("td").nth(1)).toHaveText(SCRIPT.te);
    }
    await expect(sheet.getByRole("columnheader", { name: "Keep in English letters" })).toBeVisible();
    await expect(sheetRows.filter({ hasText: "LOTO" }).first().locator("td").last()).toContainText("LOTO");

    await settleForScan(page);
    await expectNoA11yViolations(page);

    await test.step("the Hindi tab opens the Hindi sheet", async () => {
      const tab = page.getByRole("navigation", { name: "Translation language" }).getByRole("link", { name: "Hindi", exact: true });
      await expect(tab).toHaveAttribute("href", `${ADMIN_PATH}?lang=hi`);
      await tab.click();
      await expect(page).toHaveURL(new RegExp(`${ADMIN_PATH}\\?lang=hi$`));
      await expect(page.getByTestId("prep-review-sheet").getByRole("heading", { level: 2 })).toHaveText(`Interview and trade test guide: Hindi (${LABEL.hi})`);
      await expect(page.getByTestId("prep-review-sheet").getByRole("columnheader", { name: `Hindi (${LABEL.hi})` })).toBeVisible();
    });

    await test.step("an unknown language is page not found", async () => {
      // Streamed under the /admin/content loading skeleton, so the status can be 200: the not-found view is the check.
      expect([200, 404]).toContain((await page.goto(`${ADMIN_PATH}?lang=xx`))?.status() ?? 0);
      await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that page" })).toBeVisible();
      await expect(page.getByTestId("prep-review-sheet")).toHaveCount(0);
    });

    await test.step("finance has no menu item and is refused the page", async () => {
      const finance = await newPage(browser, baseURL, "finance");
      await expect(finance.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
      await expect(adminNavItem(finance)).toHaveCount(0);
      // The /admin/content loading skeleton streams before the page checks the permission (status 200 or 403).
      expect([200, 403]).toContain((await finance.goto(ADMIN_PATH))?.status() ?? 0);
      await expect(finance.getByRole("heading", { level: 1, name: /don.t have access to this page/i })).toBeVisible();
      await expect(finance.getByTestId("prep-review-sheet")).toHaveCount(0);
      await finance.context().close();
    });

    await test.step("a signed-out visitor is sent to sign in", async () => {
      const visitor = await newPage(browser, baseURL);
      await visitor.goto(`${ADMIN_PATH}?lang=te`);
      await expect(visitor).toHaveURL(/\/sign-in/);
      await expect(visitor.getByTestId("prep-review-sheet")).toHaveCount(0);
      await visitor.context().close();
    });
  });

  test("a visitor reads the English guide with its sources, links and structured data", async ({ page }) => {
    test.setTimeout(300_000);
    const errors = collectErrors(page);
    await openPublic(page, PATH);

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(H1);
    expect(await langOf(h1)).toBe("en");

    const sections = page.getByTestId("prep-section");
    await expect(sections).toHaveCount(SECTIONS.length);
    for (const [i, [id, heading]] of SECTIONS.entries()) {
      await expect(sections.nth(i)).toHaveAttribute("data-section", id);
      await expect(sections.nth(i).getByRole("heading", { level: 2 })).toHaveText(heading);
      await expect(sections.nth(i).getByRole("heading", { level: 2 })).toHaveAttribute("id", `prep-${id}`);
    }
    const neverPay = page.locator('[data-section="never-pay"]');
    await expect(neverPay).toContainText("Venkat Sai never charges candidates a placement fee.");
    await expect(page.locator('[data-section="trade-test"]')).toContainText("It is not a government certificate");
    await expect(page.getByTestId("prep-checklist").getByRole("listitem")).toHaveCount(CHECKLIST_ITEMS);
    await expect(page.locator('[data-section="answers"]').getByRole("heading", { level: 3 }).first()).toHaveText("Tell us about your experience.");

    // Links to the related pages (bare: no language was picked).
    for (const href of LINKED_PATHS) expect(await guide(page).locator(`a[href="${href}"]`).count(), href).toBeGreaterThan(0);
    await expect(neverPay.getByRole("link", { name: "Verify our staff" })).toHaveAttribute("href", "/verify-staff");
    await expect(neverPay.getByRole("link", { name: "How to stay safe from fake agents" })).toHaveAttribute("href", "/safe-recruitment");
    await expect(page.getByTestId("prep-next-links").getByRole("link")).toHaveCount(6);

    // Official sources open in a new tab and pass no ranking.
    const official = page.getByTestId("prep-sources").getByRole("link");
    expect(await official.count()).toBeGreaterThanOrEqual(5);
    for (const link of await official.all()) {
      await expect(link).toHaveAttribute("href", /^https:\/\//);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /\bnoopener\b/);
      await expect(link).toHaveAttribute("rel", /\bnofollow\b/);
      await expect(link).toHaveAccessibleName(/\(opens in a new tab\)$/);
    }
    await expect(neverPay.getByTestId("prep-sources").getByRole("link", { name: /eMigrate/ })).toBeVisible();

    // SEO: the canonical is /prepare and there is no hreflang while no translation is live.
    await expect(canonical(page)).toHaveAttribute("href", /\/prepare$/);
    if (!published().length) {
      await expect(alternates(page)).toHaveCount(0);
      await expect(page.getByTestId("language-switch")).toHaveCount(0);
    }
    const jsonLd = (await guide(page).locator('script[type="application/ld+json"]').allTextContents()).flatMap((t) => JSON.parse(t) as Record<string, unknown>[]);
    const breadcrumb = jsonLd.find((d) => d["@type"] === "BreadcrumbList");
    const webPage = jsonLd.find((d) => d["@type"] === "WebPage");
    expect(breadcrumb, "BreadcrumbList").toBeTruthy();
    expect(webPage, "WebPage").toMatchObject({ name: H1, inLanguage: "en", lastReviewed: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(String(webPage?.url)).toMatch(/\/prepare$/);
    await expect(page.getByTestId("prep-review-note").locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);

    // "On this page" jumps to each heading.
    const toc = contents(page).getByRole("link");
    await expect(toc).toHaveCount(SECTIONS.length);
    await toc.filter({ hasText: "What you never pay for" }).click();
    await expect(page).toHaveURL(/#prep-never-pay$/);
    await expect(page.locator("#prep-never-pay")).toBeInViewport();
    await contents(page).getByRole("link", { name: "What to bring" }).click();
    await expect(page.locator("#prep-bring")).toBeInViewport();

    await settleForScan(page);
    await expectNoA11yViolations(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("on paper only the guide prints, with tick boxes and the source addresses", async ({ page }) => {
    test.setTimeout(300_000);
    await openPublic(page, PATH);
    const print = page.getByRole("button", { name: "Print or save as PDF" });
    await expect(print).toBeVisible();
    const source = page.locator('[data-section="trade-test"]').getByTestId("prep-sources").getByRole("link").first();
    const sourceUrl = (await source.getAttribute("href")) ?? "";
    expect(sourceUrl).toMatch(/^https:\/\//);
    expect(await source.evaluate((a) => getComputedStyle(a, "::after").content)).toBe("none");

    await page.emulateMedia({ media: "print" });
    try {
      await expect(page.getByRole("banner")).toBeHidden();
      await expect(page.getByRole("contentinfo")).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeHidden();
      await expect(print).toBeHidden();
      await expect(guide(page).getByRole("link", { name: /^Ask us on WhatsApp/ })).toBeHidden();
      await expect(page.getByTestId("prep-contents")).toBeHidden();
      await expect(page.getByTestId("prep-next-links")).toBeHidden();
      for (const s of await page.getByTestId("language-switch").all()) await expect(s).toBeHidden();
      for (const img of await guide(page).locator("section").first().locator("img").all()) await expect(img).toBeHidden();
      await expect(page.getByRole("heading", { level: 1, name: H1 })).toBeVisible();

      const items = page.getByTestId("prep-checklist").getByRole("listitem");
      await expect(items).toHaveCount(CHECKLIST_ITEMS);
      for (const item of await items.all()) {
        await expect(item).toBeVisible();
        await expect(item.locator('span[aria-hidden="true"]').first()).toBeVisible();
      }
      // Official links print their address after the name.
      expect(await source.evaluate((a) => getComputedStyle(a, "::after").content)).toBe(`" (${sourceUrl})"`);
      expect(await source.evaluate((a) => getComputedStyle(a, "::after").display)).not.toBe("none");

      const pdf = await PDFDocument.load(await page.pdf({ printBackground: true }));
      expect(pdf.getPageCount()).toBeGreaterThan(1);
      const size = `${Math.round(pdf.getPage(0).getWidth())}x${Math.round(pdf.getPage(0).getHeight())}`;
      expect(["595x842", "612x792"], "A4 or US Letter").toContain(size);
    } finally {
      await page.emulateMedia({ media: "screen" });
    }
  });

  test("a language that is not checked yet: the English guide with a short note in that language", async ({ page, context, baseURL }) => {
    const locale = notLive();
    test.skip(!locale, "Hindi and Telugu are both live");
    test.setTimeout(300_000);
    const errors = collectErrors(page);
    await openPublic(page, `${PATH}?lang=${locale}`);

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(H1);
    expect(await langOf(h1)).toBe("en");
    expect(await langOf(page.getByTestId("prep-section").first())).toBe("en");
    const missing = page.getByTestId("practice-language-missing");
    await expect(missing).toBeVisible();
    await expect(missing).toHaveAttribute("lang", locale!);
    await expect(missing).toHaveText(SCRIPT[locale!]);
    await expect(missing).toContainText(LABEL[locale!]);
    await expect(page.getByTestId("practice-translation-note")).toHaveCount(0);

    // SEO: the English canonical, and no alternate names the language asked for.
    await expect(canonical(page)).toHaveAttribute("href", /\/prepare$/);
    await expect(page.locator(`link[rel="alternate"][hreflang="${locale}"]`)).toHaveCount(0);
    if (!published().length) {
      await expect(alternates(page)).toHaveCount(0);
      await expect(page.getByTestId("language-switch")).toHaveCount(0);
    }
    // The language asked for carries on to the pages that have it.
    await expect(guide(page).locator(`a[href="/practice-tests?lang=${locale}"]`).first()).toBeVisible();
    await expect(guide(page).locator(`a[href="/safe-recruitment?lang=${locale}"]`).first()).toBeVisible();
    await expect(guide(page).locator(`a[href="/verify-staff?lang=${locale}"]`).first()).toBeVisible();
    await expect(guide(page).locator('a[href="/before-you-fly"]').first()).toBeVisible();

    await settleForScan(page);
    await expectNoA11yViolations(page);

    await test.step("?lang=or and ?lang=en are English with no note", async () => {
      for (const lang of ["or", "en"]) {
        await openPublic(page, `${PATH}?lang=${lang}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1);
        await expect(page.getByTestId("practice-language-missing")).toHaveCount(0);
        await expect(page.getByTestId("practice-translation-note")).toHaveCount(0);
        await expect(canonical(page)).toHaveAttribute("href", /\/prepare$/);
      }
    });

    await test.step("the saved language without ?lang= gets the note too, and the links stay bare", async () => {
      await context.addCookies([{ name: "vsg_locale", value: locale!, url: baseURL ?? page.url() }]);
      await openPublic(page, PATH);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1);
      await expect(page.getByTestId("practice-language-missing")).toHaveAttribute("lang", locale!);
      await expect(canonical(page)).toHaveAttribute("href", /\/prepare$/);
      await expect(guide(page).locator('a[href="/practice-tests"]').first()).toBeVisible();
      await expect(guide(page).locator('a[href^="/practice-tests?lang="]')).toHaveCount(0);
    });

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("a checked translation is shown in its language with its own canonical, hreflang and switch", async ({ page }) => {
    const locale = published()[0];
    test.skip(!locale, "no checked translation yet");
    test.setTimeout(300_000);
    const errors = collectErrors(page);
    await openPublic(page, `${PATH}?lang=${locale}`);

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(SCRIPT[locale!]);
    expect(await langOf(h1)).toBe(locale);
    await expect(page.getByTestId("practice-language-missing")).toHaveCount(0);
    const note = page.getByTestId("practice-translation-note");
    await expect(note).toBeVisible();
    await expect(note.getByRole("link")).toHaveAttribute("href", `${PATH}?lang=en`);

    await expect(canonical(page)).toHaveAttribute("href", new RegExp(`/prepare\\?lang=${locale}$`));
    for (const hreflang of ["en", locale!, "x-default"]) await expect(page.locator(`link[rel="alternate"][hreflang="${hreflang}"]`)).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute("href", /\/prepare$/);
    const languages = page.getByTestId("language-switch");
    await expect(languages.getByRole("link", { name: LABEL[locale!] })).toHaveAttribute("aria-current", "true");
    await expect(languages.getByRole("link", { name: "English" })).toHaveAttribute("href", `${PATH}?lang=en`);

    await settleForScan(page);
    await expectNoA11yViolations(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("/book, an interview day's confirmation and pass and the trade pages link to the guide; a training date does not", async ({ page, browser, baseURL }) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    const stamp = unique();

    await test.step("/book and the trade page", async () => {
      await openPublic(page, "/book");
      await expect(page.getByTestId("prep-guide-link")).toHaveAttribute("href", PATH);
      await expect(page.getByTestId("prep-guide-link")).toHaveText("How the interview and trade test work, and what to bring");
      await openPublic(page, "/trade-jobs/welder");
      const box = page.getByTestId("prep-guide-box");
      await expect(box.getByRole("heading", { level: 2, name: "Getting ready for the interview and trade test" })).toBeVisible();
      await expect(box.getByRole("link", { name: "Read the guide" })).toHaveAttribute("href", PATH);
    });

    const staff = await newPage(browser, baseURL, "admin", "/admin/bookings");
    const visitor = await newPage(browser, baseURL);
    const slots: Slot[] = [];
    try {
      await test.step("an interview day: the confirmation and the entry pass link to the guide", async () => {
        const slot = await createSlot(staff, "Interview day", `E2E prep guide interview ${stamp}`);
        slots.push(slot);
        const confirmation = await bookAsVisitor(visitor, slot.code, `E2E Prep Person A ${stamp}`, mobile(0));
        await expect(confirmation.getByTestId("prep-guide-link")).toHaveAttribute("href", PATH);
        const pass = confirmation.getByTestId("booking-pass-link");
        if (await pass.count()) {
          // The pass address is absolute (the site's own origin): open its path on this server.
          const passUrl = new URL((await pass.getAttribute("href")) ?? "", baseURL);
          await openPublic(visitor, `${passUrl.pathname}${passUrl.search}`);
          await expect(visitor.getByRole("button", { name: "Print or save this pass" })).toBeVisible();
          await expect(visitor.getByTestId("prep-guide-link")).toHaveAttribute("href", PATH);
        }
      });

      await test.step("a training date: no guide link on the confirmation", async () => {
        const slot = await createSlot(staff, "Training", `E2E prep guide training ${stamp}`);
        slots.push(slot);
        const confirmation = await bookAsVisitor(visitor, slot.code, `E2E Prep Person B ${stamp}`, mobile(1));
        await expect(confirmation.getByTestId("prep-guide-link")).toHaveCount(0);
        const pass = confirmation.getByTestId("booking-pass-link");
        if (await pass.count()) {
          const passUrl = new URL((await pass.getAttribute("href")) ?? "", baseURL);
          await openPublic(visitor, `${passUrl.pathname}${passUrl.search}`);
          await expect(visitor.getByRole("button", { name: "Print or save this pass" })).toBeVisible();
          await expect(visitor.getByTestId("prep-guide-link")).toHaveCount(0);
        }
      });
    } finally {
      for (const slot of slots) await cancelSlot(staff, slot.id);
      await visitor.context().close();
      await staff.context().close();
    }
    expect(serverErrors()).toEqual([]);
  });

  test("the footer and the sitemap link to the guide", async ({ page, request }) => {
    test.setTimeout(240_000);
    await openPublic(page, "/");
    await expect(footerLink(page)).toHaveAttribute("href", PATH);
    const res = await request.get("/sitemap.xml", { timeout: 180_000 });
    expect(res.status()).toBe(200);
    expect(await res.text()).toMatch(/<loc>[^<]*\/prepare<\/loc>/);
  });

  test("switched off: languages off is English only; guide off is page not found with every link gone; back on again", async ({ page, browser, baseURL, request }) => {
    test.skip(!existsSync(FLAG_SCRIPT), `Needs ${FLAG_SCRIPT} (set E2E_LOCAL_FLAG_SCRIPT)`);
    test.setTimeout(420_000);
    const staff = await newPage(browser, baseURL, "content", ADMIN_PATH);
    const locale = notLive() ?? "te";

    await test.step("languages off: ?lang= is ignored and staff see the notice", async () => {
      setFlags("off", FLAG_LANGUAGES);
      try {
        await openPublic(page, `${PATH}?lang=${locale}`);
        const h1 = page.getByRole("heading", { level: 1 });
        await expect(h1).toHaveText(H1);
        expect(await langOf(h1)).toBe("en");
        await expect(page.getByTestId("practice-language-missing")).toHaveCount(0);
        await expect(page.getByTestId("practice-translation-note")).toHaveCount(0);
        await expect(page.getByTestId("language-switch")).toHaveCount(0);
        await expect(alternates(page)).toHaveCount(0);
        await expect(canonical(page)).toHaveAttribute("href", /\/prepare$/);

        await staff.goto(ADMIN_PATH);
        await expect(staff.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
        const notice = staff.getByTestId("feature-off-notice");
        await expect(notice).toHaveCount(1);
        await expect(notice).toContainText("Interview and trade test guide in Hindi and Telugu (checked translations only) is switched off.");
        await expect(staff.getByTestId("prep-translation-status")).toHaveCount(LANGS.length);
        await expect(staff.getByRole("link", { name: "View on the website" })).toHaveCount(0);
      } finally {
        setFlags("reset", FLAG_LANGUAGES);
      }
    });

    await test.step("guide off: /prepare is not found, the links are gone and staff still see the sheet", async () => {
      setFlags("off", FLAG_GUIDE);
      try {
        const res = await page.goto(PATH, { timeout: 180_000 });
        expect(res?.status()).toBe(404);
        await expect(page.getByRole("heading", { level: 1, name: H1 })).toHaveCount(0);
        await expect(page.getByTestId("prep-section")).toHaveCount(0);

        await openPublic(page, "/book");
        await expect(page.getByRole("contentinfo")).toBeVisible();
        await expect(page.getByTestId("prep-guide-link")).toHaveCount(0);
        await expect(footerLink(page)).toHaveCount(0);
        await expect(page.locator(`a[href^="${PATH}"]`)).toHaveCount(0);

        await openPublic(page, "/trade-jobs/welder");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByTestId("prep-guide-box")).toHaveCount(0);

        const sitemap = await request.get("/sitemap.xml", { timeout: 180_000 });
        expect(await sitemap.text()).not.toContain("/prepare<");

        await staff.goto(ADMIN_PATH);
        await expect(staff.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
        await expect(staff.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
        await expect(adminNavItem(staff)).toHaveCount(0);
        await expect(staff.getByTestId("feature-off-notice")).toContainText("Interview and trade test guide for workers (/prepare) is switched off.");
        await expect(staff.getByTestId("prep-review-sheet")).toBeVisible();
      } finally {
        setFlags("reset", FLAG_GUIDE);
      }
    });

    await test.step("back on: the guide, its links and the note return", async () => {
      await openPublic(page, `${PATH}?lang=${locale}`);
      await expect(page.getByRole("heading", { level: 1, name: H1 })).toBeVisible();
      if (states[locale] !== "published") await expect(page.getByTestId("practice-language-missing")).toHaveAttribute("lang", locale);
      await expect(footerLink(page)).toHaveAttribute("href", PATH);
      await staff.goto(ADMIN_PATH);
      await expect(staff.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
      await expect(adminNavItem(staff).first()).toBeVisible();
      await expect(staff.getByTestId("feature-off-notice")).toHaveCount(0);
    });
    await staff.context().close();
  });
});
