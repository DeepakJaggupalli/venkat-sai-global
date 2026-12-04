import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { expect as baseExpect, test, type Page } from "@playwright/test";

import { dismissConsentBanner } from "./admin-ops-helpers";
import { collectErrors, settleForScan } from "./public-helpers";
import { expectNoA11yViolations } from "./support";

/**
 * Practice tests (site.practice_tests): signed-out visitors pick one of the free tests at /practice-tests, answer every
 * question on /practice-tests/<slug>, and get the score, every question marked right or wrong with the explanation,
 * "Try again" and the next steps (book a trade test, send a CV, share the score on WhatsApp). The trade pages, /book,
 * the footer and the sitemap link to the tests. With the switch off the pages are "page not found" and every link
 * to them is gone.
 *
 * The switch is turned off through the local database with E:\VenkatSaiGlobal-work\tmp\local-flag.mjs (override with
 * E2E_LOCAL_FLAG_SCRIPT; it refuses any database that is not on 127.0.0.1 / localhost) and always turned back on.
 */

// The dev server compiles routes on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const PATH = "/practice-tests";
const WELDER = "/practice-tests/welder";
const FLAG = "site.practice_tests";
const FLAG_SCRIPT = process.env.E2E_LOCAL_FLAG_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-flag.mjs";
const INDEX_HEADING = "Practise for your trade test";
const WELDER_HEADING = "Welder practice test";
const QUESTIONS = 12;

/** "off" stores the switch as off in the local database; "reset" deletes that row, so the default (on) applies again. */
function setFlag(mode: "off" | "reset"): void {
  execFileSync(process.execPath, [FLAG_SCRIPT, mode, FLAG], { stdio: "pipe", timeout: 30_000 });
}

function footerLink(page: Page) {
  return page.getByRole("contentinfo").getByTestId("footer-practice-tests");
}

test.describe("Practice tests", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: { width: 1440, height: 900 } });
  // The last test switches the feature off for the whole site, so the tests run one after another.
  test.describe.configure({ mode: "serial" });

  test("the index lists the eight free tests with the practice-only note", async ({ page }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    const res = await page.goto(PATH, { timeout: 180_000 });
    expect(res?.status()).toBe(200);
    await dismissConsentBanner(page);

    await expect(page.getByRole("heading", { level: 1, name: INDEX_HEADING })).toBeVisible();
    await expect(page.getByTestId("practice-only-note")).toContainText("Practice only: this is not the official trade test and gives no certificate.");

    const cards = page.getByTestId("practice-test-list").getByRole("listitem");
    await expect(cards).toHaveCount(8);
    const welder = cards.filter({ has: page.getByRole("heading", { level: 3, name: WELDER_HEADING }) });
    await expect(welder).toHaveCount(1);
    await expect(welder.getByRole("link", { name: WELDER_HEADING })).toHaveAttribute("href", WELDER);
    await expect(welder).toContainText(`Questions:${QUESTIONS}`);
    await expect(welder).toContainText("Suits:Welders");
    await expect(cards.first().getByRole("link")).toHaveAttribute("href", "/practice-tests/site-safety");

    await expect(footerLink(page)).toHaveAttribute("href", PATH);

    await settleForScan(page);
    await expectNoA11yViolations(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("a visitor answers the welder test and sees the score, explanations and next steps", async ({ page }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    const res = await page.goto(WELDER, { timeout: 180_000 });
    expect(res?.status()).toBe(200);
    await dismissConsentBanner(page);
    await expect(page.getByRole("heading", { level: 1, name: WELDER_HEADING })).toBeVisible();
    await expect(page).toHaveTitle(/Welder practice test/);
    await expect(page.getByTestId("practice-only-note")).toBeVisible();
    await expect(page.getByTestId("practice-other-tests").getByRole("link")).toHaveCount(7);

    const quiz = page.getByTestId("practice-quiz");
    const groups = quiz.getByRole("group");
    await expect(groups).toHaveCount(QUESTIONS);
    // The answers stay hidden until the test is submitted.
    await expect(page.getByTestId("practice-result")).toHaveCount(0);

    await settleForScan(page);
    await expectNoA11yViolations(page);

    // Submitting with nothing chosen is stopped by the browser (every radio group is required).
    await page.getByTestId("practice-submit").click();
    await expect(page.getByTestId("practice-result")).toHaveCount(0);

    // Pick the first option of every question. Hydration can lag behind the first paint, so retry until it counts.
    await expect(async () => {
      for (let i = 0; i < QUESTIONS; i++) await groups.nth(i).getByRole("radio").first().check();
      await expect(page.getByTestId("practice-progress")).toHaveText(`${QUESTIONS} of ${QUESTIONS} answered`, { timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    await page.getByTestId("practice-submit").click();

    const result = page.getByTestId("practice-result");
    await expect(result).toBeVisible();
    const score = page.getByTestId("practice-score");
    await expect(score).toHaveText(new RegExp(`^You scored \\d+ out of ${QUESTIONS}$`));
    await expect(score).toBeFocused();
    const correct = Number((await score.textContent())?.match(/You scored (\d+)/)?.[1]);

    // Every question is marked, with an explanation; the right count matches the score.
    const reviews = page.getByTestId("practice-review");
    await expect(reviews).toHaveCount(QUESTIONS);
    await expect(page.locator('[data-testid="practice-review"][data-correct="true"]')).toHaveCount(correct);
    await expect(page.locator('[data-testid="practice-review"][data-correct="false"]')).toHaveCount(QUESTIONS - correct);
    for (let i = 0; i < QUESTIONS; i++) {
      const review = reviews.nth(i);
      await expect(review).toContainText("Your answer:");
      await expect(review.locator("p").last()).toHaveText(/\S.*\.$/);
    }
    const wrong = page.locator('[data-testid="practice-review"][data-correct="false"]').first();
    await expect(wrong).toContainText("Wrong");
    await expect(wrong).toContainText("Right answer:");

    // Next steps: book a trade test, send a CV, share the score ("x/12") on WhatsApp.
    await expect(result.getByTestId("practice-book")).toHaveAttribute("href", "/book");
    await expect(result.getByTestId("practice-book")).toHaveText("Book a trade test");
    await expect(result.getByTestId("landing-send-cv")).toHaveAttribute("href", "/send-cv");
    const share = result.getByTestId("practice-share");
    await expect(share).toHaveAccessibleName(/Share your score on WhatsApp/);
    const href = (await share.getAttribute("href")) ?? "";
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    const text = decodeURIComponent(href.slice("https://wa.me/?text=".length));
    expect(text).toContain(`I scored ${correct}/${QUESTIONS} on the Welder practice test at Venkat Sai Global.`);
    expect(text).toMatch(/https?:\/\/\S+\/practice-tests\/welder$/);

    await settleForScan(page);
    await expectNoA11yViolations(page);

    // "Try again" clears the answers and puts focus back on the questions.
    await page.getByTestId("practice-retry").click();
    await expect(page.getByTestId("practice-result")).toHaveCount(0);
    await expect(page.getByTestId("practice-progress")).toHaveText(`0 of ${QUESTIONS} answered`);
    await expect(quiz.getByRole("heading", { level: 2, name: "Questions" })).toBeFocused();
    await expect(quiz.getByRole("radio", { checked: true })).toHaveCount(0);

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("the welder trade page and /book link to the practice tests", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/trade-jobs/welder", { timeout: 180_000 });
    const box = page.getByTestId("landing-practice-tests");
    await expect(box.getByRole("heading", { level: 2, name: "Practise for the trade test" })).toBeVisible();
    const links = box.getByRole("link");
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute("href", WELDER);
    await expect(links.first()).toContainText(WELDER_HEADING);
    await expect(links.nth(1)).toHaveAttribute("href", "/practice-tests/site-safety");

    await page.goto("/book", { timeout: 180_000 });
    await expect(page.getByTestId("practice-tests-link")).toHaveAttribute("href", PATH);
  });

  test("sitemap.xml lists the index and every test", async ({ request }) => {
    const res = await request.get("/sitemap.xml", { timeout: 180_000 });
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toMatch(/<loc>[^<]*\/practice-tests<\/loc>/);
    expect(xml).toMatch(/<loc>[^<]*\/practice-tests\/welder<\/loc>/);
    expect(xml.match(/<loc>[^<]*\/practice-tests\/[a-z-]+<\/loc>/g) ?? []).toHaveLength(8);
  });

  test("switched off: page not found and every link gone; switched back on: back again", async ({ page, request }) => {
    test.skip(!existsSync(FLAG_SCRIPT), `Needs ${FLAG_SCRIPT} (set E2E_LOCAL_FLAG_SCRIPT)`);
    test.setTimeout(300_000);
    setFlag("off");
    try {
      for (const path of [PATH, WELDER]) {
        const res = await page.goto(path, { timeout: 180_000 });
        expect(res?.status(), path).toBe(404);
      }
      await expect(page.getByRole("heading", { level: 1, name: WELDER_HEADING })).toHaveCount(0);
      await expect(page.getByTestId("practice-quiz")).toHaveCount(0);

      await page.goto("/trade-jobs/welder", { timeout: 180_000 });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("landing-practice-tests")).toHaveCount(0);
      await expect(page.locator('a[href^="/practice-tests"]')).toHaveCount(0);

      await page.goto("/book", { timeout: 180_000 });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("contentinfo")).toBeVisible();
      await expect(page.getByTestId("practice-tests-link")).toHaveCount(0);
      await expect(footerLink(page)).toHaveCount(0);
      await expect(page.locator('a[href^="/practice-tests"]')).toHaveCount(0);

      const sitemap = await request.get("/sitemap.xml", { timeout: 180_000 });
      expect(await sitemap.text()).not.toContain("/practice-tests");
    } finally {
      setFlag("reset");
    }

    const res = await page.goto(WELDER, { timeout: 180_000 });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: WELDER_HEADING })).toBeVisible();
    await expect(footerLink(page)).toBeVisible();
    await page.goto("/trade-jobs/welder", { timeout: 180_000 });
    await expect(page.getByTestId("landing-practice-tests").getByRole("link", { name: new RegExp(WELDER_HEADING) })).toHaveAttribute("href", WELDER);
  });
});
