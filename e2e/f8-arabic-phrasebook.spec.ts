import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { expect as baseExpect, test, type Page } from "@playwright/test";

import { dismissConsentBanner } from "./admin-ops-helpers";
import { collectErrors, settleForScan } from "./public-helpers";
import { expectNoA11yViolations } from "./support";

/**
 * Arabic phrasebook (site.arabic_phrasebook): signed-out visitors read /arabic-for-work (safety words first, every
 * phrase with the Arabic, a sound guide and the same sound in Telugu and Hindi letters), print it without the site
 * chrome, and find it from the footer, /before-you-fly, the Gulf country pages and the sitemap. With the switch off
 * the page is "page not found" and every link to it is gone.
 *
 * The switch is turned off through the local database with E:\VenkatSaiGlobal-work\tmp\local-flag.mjs (override with
 * E2E_LOCAL_FLAG_SCRIPT; it refuses any database that is not on 127.0.0.1 / localhost) and always turned back on.
 */

// The dev server compiles routes on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const PATH = "/arabic-for-work";
const FLAG = "site.arabic_phrasebook";
const FLAG_SCRIPT = process.env.E2E_LOCAL_FLAG_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-flag.mjs";
const LINK_NAME = "Arabic for work: phrasebook";

/** "off" stores the switch as off in the local database; "reset" deletes that row, so the default (on) applies again. */
function setFlag(mode: "off" | "reset"): void {
  execFileSync(process.execPath, [FLAG_SCRIPT, mode, FLAG], { stdio: "pipe", timeout: 30_000 });
}

function footerLink(page: Page) {
  return page.getByTestId("footer-jobs-abroad").getByRole("link", { name: LINK_NAME });
}

test.describe("Arabic phrasebook", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: { width: 1440, height: 900 } });
  // The last test switches the feature off for the whole site, so the tests run one after another.
  test.describe.configure({ mode: "serial" });

  test("signed-out visitors read the phrasebook, safety first, in Arabic, Telugu and Hindi", async ({ page }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    const res = await page.goto(PATH, { timeout: 180_000 });
    expect(res?.status()).toBe(200);
    await dismissConsentBanner(page);

    await expect(page.getByRole("heading", { level: 1, name: "Arabic for work: phrases for your Gulf job" })).toBeVisible();
    await expect(page).toHaveTitle(/Arabic for Work/);

    const groups = page.locator('section[data-testid^="arabic-group-"]');
    const count = await groups.count();
    expect(count).toBeGreaterThanOrEqual(8);
    await expect(groups.first()).toHaveAttribute("data-testid", "arabic-group-safety");
    // One "Jump to a topic" link per group, each to its section.
    const topics = page.getByTestId("arabic-topics").getByRole("link");
    await expect(topics).toHaveCount(count);
    await expect(topics.first()).toHaveAttribute("href", "#safety");

    const safety = page.getByTestId("arabic-group-safety");
    await expect(safety.getByRole("heading", { level: 2, name: "Safety" })).toBeVisible();
    const table = safety.getByRole("table", { name: "Safety" });
    await expect(table.getByRole("columnheader")).toHaveText(["Meaning", "Arabic", "Say it", "Telugu", "Hindi"]);

    const fire = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /^Fire!/ }) });
    await expect(fire).toHaveCount(1);
    const arabic = fire.locator('[lang="ar"]');
    await expect(arabic).toHaveText("حريق");
    await expect(arabic).toHaveAttribute("dir", "rtl");
    await expect(fire.getByRole("cell", { name: "hareeq", exact: true })).toBeVisible();
    await expect(fire.locator('td[lang="te"]')).toHaveText(/^[\p{Script=Telugu}\s]+$/u);
    await expect(fire.locator('td[lang="hi"]')).toHaveText(/^[\p{Script=Devanagari}\s]+$/u);

    // Numbers show the Eastern Arabic digit next to the normal one.
    const five = page.getByTestId("arabic-group-numbers").getByRole("row").filter({ hasText: "خمسة" });
    await expect(five.locator('[lang="ar"]').first()).toHaveText("٥");

    await expect(page.getByTestId("arabic-how-to-read")).toBeVisible();
    await expect(page.getByTestId("arabic-note")).toContainText("never charges candidates a placement fee");
    await expect(page.getByTestId("arabic-before-you-fly").getByRole("link", { name: "Read the before-you-fly checklist" })).toHaveAttribute("href", "/before-you-fly");
    await expect(footerLink(page)).toHaveAttribute("href", PATH);

    // The print button opens the browser's print dialog (stubbed here) once the page is interactive.
    const print = page.getByTestId("print-page");
    await expect(print).toHaveAccessibleName("Print or save as PDF");
    await page.evaluate(() => {
      const w = window as Window & { printed?: number };
      w.printed = 0;
      w.print = () => {
        w.printed = (w.printed ?? 0) + 1;
      };
    });
    await expect(async () => {
      await print.click();
      expect(await page.evaluate(() => (window as Window & { printed?: number }).printed)).toBeGreaterThan(0);
    }).toPass({ timeout: 30_000 });

    await settleForScan(page);
    await expectNoA11yViolations(page);

    // On paper: only the phrasebook, no site header or footer, breadcrumbs, buttons or topic links.
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("contentinfo")).toBeHidden();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeHidden();
    await expect(print).toBeHidden();
    await expect(page.getByTestId("arabic-topics")).toBeHidden();
    await expect(page.getByTestId("arabic-before-you-fly")).toBeHidden();
    await expect(table).toBeVisible();
    await expect(page.getByTestId("arabic-group-documents").getByRole("table")).toBeVisible();
    await page.emulateMedia({ media: "screen" });

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("before-you-fly and the Gulf country pages link to the phrasebook", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/before-you-fly", { timeout: 180_000 });
    await expect(page.getByTestId("before-you-fly-arabic").getByRole("link", { name: LINK_NAME })).toHaveAttribute("href", PATH);
    await page.goto("/jobs-abroad/uae", { timeout: 180_000 });
    await expect(page.getByTestId("landing-before-you-fly").getByRole("link", { name: LINK_NAME })).toHaveAttribute("href", PATH);
  });

  test("sitemap.xml lists the phrasebook", async ({ request }) => {
    const res = await request.get("/sitemap.xml", { timeout: 180_000 });
    expect(res.status()).toBe(200);
    expect(await res.text()).toMatch(/<loc>[^<]*\/arabic-for-work<\/loc>/);
  });

  test("switched off: page not found and every link gone; switched back on: back again", async ({ page, request }) => {
    test.skip(!existsSync(FLAG_SCRIPT), `Needs ${FLAG_SCRIPT} (set E2E_LOCAL_FLAG_SCRIPT)`);
    test.setTimeout(300_000);
    setFlag("off");
    try {
      const res = await page.goto(PATH, { timeout: 180_000 });
      expect(res?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "Arabic for work: phrases for your Gulf job" })).toHaveCount(0);

      await page.goto("/before-you-fly", { timeout: 180_000 });
      await expect(page.getByTestId("footer-jobs-abroad")).toBeVisible();
      await expect(footerLink(page)).toHaveCount(0);
      await expect(page.getByTestId("before-you-fly-arabic")).toHaveCount(0);

      await page.goto("/jobs-abroad/uae", { timeout: 180_000 });
      await expect(page.getByTestId("landing-before-you-fly").getByRole("link", { name: "Before you fly: checklist" })).toBeVisible();
      await expect(page.getByRole("link", { name: LINK_NAME })).toHaveCount(0);

      const sitemap = await request.get("/sitemap.xml", { timeout: 180_000 });
      expect(await sitemap.text()).not.toContain("/arabic-for-work<");
    } finally {
      setFlag("reset");
    }

    const res = await page.goto(PATH, { timeout: 180_000 });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Arabic for work: phrases for your Gulf job" })).toBeVisible();
    await expect(footerLink(page)).toBeVisible();
  });
});
