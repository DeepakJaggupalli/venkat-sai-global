import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { collectErrors, settleForScan } from "./public-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";

/**
 * Offer letter checker and take-home converter (site.offer_check), desktop only:
 * - With no exchange rate set, a visitor reads /check-my-offer in English (footer link, language switch) and sees no
 *   take-home calculator.
 * - A worker answers some points and a warning sign: the red flag, what is not written or not clear and the questions
 *   to ask show at once (worked out in the browser). On paper only the check prints. "Send to our office" needs the
 *   consent box; then the worker gets a reference and staff find a high-priority "Offer letter check" on the support
 *   desk.
 * - ?lang=hi shows the page in Hindi.
 * - A Super Admin sets the AED rate on /admin/offer-check; the public calculator then offers AED only and works out the
 *   monthly take-home and the rupee estimate with the rate's date.
 * - Finance (no settings.view) is refused the admin page; a signed-out visitor is sent to sign in.
 * - With the switch off the page is "not found", its footer and /before-you-fly links are gone, and the admin page
 *   still works with the switched-off notice. The switch and the rates are always put back.
 *
 * Switches and settings change in the local database through E:\VenkatSaiGlobal-work\tmp\local-flag.mjs and
 * local-setting.mjs (override with E2E_LOCAL_FLAG_SCRIPT / E2E_LOCAL_SETTING_SCRIPT; both refuse any database that is
 * not on 127.0.0.1 / localhost).
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const PATH = "/check-my-offer";
const ADMIN_PATH = "/admin/offer-check";
const NAV_ITEM = "Offer checker";
const FLAG = "site.offer_check";
const RATES_KEY = "offer_check.exchange_rates";
const FLAG_SCRIPT = process.env.E2E_LOCAL_FLAG_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-flag.mjs";
const SETTING_SCRIPT = process.env.E2E_LOCAL_SETTING_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-setting.mjs";
const H1 = "Check your job offer before you sign";
const TICKET_CODE = /VSG-TKT-\d{4,10}/;

/** "off" stores the switch as off in the local database; "reset" deletes that row, so the default (on) applies. */
function setFlag(mode: "off" | "reset"): void {
  execFileSync(process.execPath, [FLAG_SCRIPT, mode, FLAG], { stdio: "pipe", timeout: 30_000 });
}

/** Removes the stored exchange rates, so the default (no rate, no calculator) applies. */
function clearRates(): void {
  execFileSync(process.execPath, [SETTING_SCRIPT, "del", RATES_KEY], { stdio: "pipe", timeout: 30_000 });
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

/** Click one answer pill of a question, as a worker does (the radio itself is visually hidden inside its label). */
async function answer(page: Page, testId: string, label: string): Promise<void> {
  const question = page.getByTestId(testId);
  await question.locator("label").filter({ has: page.getByRole("radio", { name: label, exact: true }) }).click();
  await expect(question.getByRole("radio", { name: label, exact: true })).toBeChecked();
}

/** A valid Indian mobile number, different for each run. */
function mobile(): string {
  return `97${String(Date.now() % 100_000_000).padStart(8, "0")}`;
}

const footerLink = (page: Page): Locator => page.getByRole("contentinfo").getByTestId("footer-offer-check");
/** The Command Centre menu item (not the breadcrumb, which names the current page too). */
const adminNavItem = (page: Page): Locator => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: NAV_ITEM });

test.describe("offer letter checker", () => {
  test.skip(!hasCredentials("admin") || !hasCredentials("finance"), `${missingCredentials("admin")} / ${missingCredentials("finance")}`);
  test.skip(!existsSync(FLAG_SCRIPT) || !existsSync(SETTING_SCRIPT), `Needs ${FLAG_SCRIPT} and ${SETTING_SCRIPT}`);
  test.use({ viewport: DESKTOP });
  // The first test clears the rates the converter test sets; the last one switches the checker off site-wide.
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    setFlag("reset");
    clearRates();
  });

  test.afterAll(() => {
    setFlag("reset");
    clearRates();
  });

  test("with no rate set: the English page, its footer link and language switch, and no calculator", async ({ page }) => {
    test.setTimeout(300_000);
    const errors = collectErrors(page);
    await openPublic(page, PATH);

    const h1 = page.getByRole("heading", { level: 1, name: H1 });
    await expect(h1).toBeVisible();
    expect(await langOf(h1)).toBe("en");
    await expect(page.getByTestId("offer-checker")).toBeVisible();
    await expect(page.getByTestId("offer-converter")).toHaveCount(0);
    await expect(page.getByTestId("offer-summary")).toHaveText("Answer the questions above to see your result here.");
    await expect(page.locator("[data-offer-group]")).toHaveCount(5);
    await expect(page.locator('[data-testid^="offer-item-"]')).toHaveCount(19);
    await expect(page.locator('[data-testid^="offer-flag-"]')).toHaveCount(8);

    const languages = page.getByTestId("language-switch");
    for (const name of ["English", "हिन्दी", "తెలుగు"]) await expect(languages.getByRole("link", { name })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/check-my-offer$/);
    for (const hreflang of ["en", "hi", "te", "x-default"]) await expect(page.locator(`link[rel="alternate"][hreflang="${hreflang}"]`)).toHaveCount(1);

    await expect(footerLink(page)).toHaveAttribute("href", PATH);
    await expect(footerLink(page)).toHaveText("Check your job offer before you sign");

    // The help list links to our own safety pages and official sites only.
    const help = page.getByTestId("offer-help-links");
    await expect(help.getByRole("link", { name: "Warning signs of fake recruitment" })).toHaveAttribute("href", "/safe-recruitment?lang=en#warning-signs");
    await expect(help.getByRole("link", { name: /^eMigrate/ })).toHaveAttribute("target", "_blank");

    await test.step("/safe-recruitment and /before-you-fly link to the checker", async () => {
      await openPublic(page, "/safe-recruitment");
      await expect(page.getByTestId("offer-check-callout").getByRole("link")).toHaveAttribute("href", new RegExp(`^${PATH}`));
      await openPublic(page, "/before-you-fly");
      await expect(page.getByTestId("before-you-fly-offer-check").getByRole("link", { name: "Check your offer letter" })).toHaveAttribute("href", PATH);
    });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("a worker checks an offer, prints the questions and sends it; staff see a high-priority offer check", async ({ page, browser, baseURL }) => {
    test.setTimeout(420_000);
    const errors = collectErrors(page);
    const serverErrors = watchServerErrors(page);
    await openPublic(page, PATH);
    await expect(page.getByRole("heading", { level: 1, name: H1 })).toBeVisible();

    await test.step("answers give the red flag, what is missing or unclear and the questions to ask", async () => {
      // The first pick needs a hydrated page; retry until React takes it.
      await expect(async () => {
        await answer(page, "offer-item-employer_name", "Written clearly");
        await expect(page.getByTestId("offer-summary")).toContainText("1 of 19 written clearly", { timeout: 2_000 });
      }).toPass({ timeout: 60_000 });
      await answer(page, "offer-item-air_ticket", "Not written");
      await answer(page, "offer-item-overtime", "Written, but not clear");
      await answer(page, "offer-flag-fee_demanded", "Yes");

      const summary = page.getByTestId("offer-summary");
      await expect(summary).toHaveAttribute("aria-live", "polite");
      await expect(summary).toContainText("1 of 19 written clearly");
      await expect(summary).toContainText("23 points or questions not answered yet");

      const red = page.getByTestId("offer-red-fee_demanded");
      await expect(red).toBeVisible();
      await expect(red).toContainText("Red flag:");
      await expect(red).toContainText("Asking workers for money for a job is a common sign of fraud.");
      await expect(red.getByRole("link", { name: "Report a fake job or agent" })).toHaveAttribute("href", "/verify-staff?lang=en#report");
      await expect(red.getByRole("link", { name: "Warning signs of fake recruitment" })).toHaveAttribute("href", "/safe-recruitment?lang=en#warning-signs");
      await expect(red.getByRole("link", { name: /National Cyber Crime Reporting Portal/ })).toHaveAttribute("target", "_blank");

      await expect(page.getByTestId("offer-missing")).toContainText("Not written in your offer");
      await expect(page.getByTestId("offer-missing").getByRole("listitem")).toHaveText(["Air ticket"]);
      await expect(page.getByTestId("offer-unclear").getByRole("listitem")).toHaveText(["Overtime pay"]);
      await expect(page.getByTestId("offer-not-guarantee")).toBeVisible();
      await expect(page.getByTestId("offer-all-written")).toHaveCount(0);

      const questions = page.getByTestId("offer-questions");
      await expect(questions.locator('[data-ask="air_ticket"]')).toHaveText("Who pays my air ticket to go, and to come back home?");
      await expect(questions.locator('[data-ask="overtime"]')).toHaveText("How is overtime paid?");
      await expect(questions.locator("[data-ask]")).toHaveCount(2);

      // Nothing is put in the address bar.
      expect(new URL(page.url()).search).toBe("");
      await settleForScan(page);
      await expectNoA11yViolations(page);
    });

    await test.step("on paper: the check and the questions print; the send form and the site footer do not", async () => {
      await page.emulateMedia({ media: "print" });
      try {
        await expect(page.getByTestId("offer-questions")).toBeVisible();
        await expect(page.getByTestId("offer-red-fee_demanded")).toBeVisible();
        await expect(page.locator("#offer-send")).toBeHidden();
        await expect(page.getByRole("contentinfo")).toBeHidden();
        await expect(page.getByTestId("language-switch")).toBeHidden();
        // Only the chosen answer of a question prints.
        await expect(page.getByTestId("offer-item-air_ticket").locator("label", { hasText: "Not written" })).toBeVisible();
        await expect(page.getByTestId("offer-item-air_ticket").locator("label", { hasText: "Written clearly" })).toBeHidden();
      } finally {
        await page.emulateMedia({ media: "screen" });
      }
    });

    let code = "";
    await test.step("send to our office: refused without consent, then a reference", async () => {
      const form = page.getByTestId("offer-send-form");
      await form.getByLabel(/Your phone number/).fill(mobile());
      await form.getByLabel(/Employer or company name in the offer/).fill("E2E Offer Check Employer");
      await form.getByTestId("offer-send-submit").click();
      await expect(form.getByText("Tick the box to agree that we may contact you.")).toBeVisible();
      await expect(form.getByTestId("offer-send-consent")).toHaveAttribute("aria-invalid", "true");
      // What was typed is kept after the refusal.
      await expect(form.getByLabel(/Employer or company name in the offer/)).toHaveValue("E2E Offer Check Employer");

      await form.getByTestId("offer-send-consent").check();
      await form.getByTestId("offer-send-submit").click();
      const sent = page.getByTestId("offer-sent");
      await expect(sent).toBeVisible({ timeout: 60_000 });
      await expect(sent.getByRole("heading", { name: "Sent to our office" })).toBeFocused();
      const text = (await page.getByTestId("offer-sent-code").textContent()) ?? "";
      code = text.match(TICKET_CODE)?.[0] ?? "";
      expect(code, text).toMatch(TICKET_CODE);
      // The answers stay on screen after sending.
      await expect(page.getByTestId("offer-red-fee_demanded")).toBeVisible();
    });

    await test.step("staff find the check on the support desk as a high-priority offer letter check", async () => {
      const staff = await newPage(browser, baseURL, "admin", "/admin");
      try {
        await staff.goto(`/admin/support?category=offer_check&q=${encodeURIComponent(code)}`, { timeout: 180_000 });
        const row = staff.getByRole("row").filter({ hasText: code });
        await expect(row).toHaveCount(1);
        await expect(row).toContainText("Offer letter check");
        await expect(row).toContainText("High");
      } finally {
        await staff.context().close();
      }
    });

    expect(errors, errors.join("\n")).toEqual([]);
    expect(serverErrors()).toEqual([]);
  });

  test("?lang=hi shows the page in Hindi", async ({ page }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    await openPublic(page, `${PATH}?lang=hi`);
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(/[\u0900-\u097F]/);
    expect(await langOf(h1)).toBe("hi");
    expect(await langOf(page.getByTestId("offer-checker"))).toBe("hi");
    const legend = page.getByTestId("offer-item-employer_name").locator("legend");
    await expect(legend).toHaveText(/[\u0900-\u097F]/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/check-my-offer\?lang=hi$/);
    await expect(page.getByTestId("language-switch").getByRole("link", { name: "हिन्दी" })).toHaveAttribute("aria-current", "true");
    // Our own links keep the page language.
    await expect(page.getByTestId("offer-help-links").locator('a[href="/safe-recruitment?lang=hi#warning-signs"]')).toHaveCount(1);
    await settleForScan(page);
    await expectNoA11yViolations(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("staff set the AED rate; the calculator offers AED only and works out the take-home in rupees", async ({ page, browser, baseURL }) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", ADMIN_PATH);
    await expect(page.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
    await expect(adminNavItem(page).first()).toBeVisible();
    await expect(page.getByTestId("feature-off-notice")).toHaveCount(0);
    await expect(page.getByTestId("rate-set-on-AED")).toHaveText("Not set: not offered on the public page");

    await expect(async () => {
      await page.getByTestId("rate-AED").fill("22.75");
      await expect(page.getByText("1,000 AED is about")).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    await page.getByTestId("offer-rates-save").click();
    await expect(page.getByText("Rates saved (AED).").first()).toBeVisible();
    await expect(page.getByTestId("rate-set-on-AED")).toHaveText(/^Set on /);
    const setOn = ((await page.getByTestId("rate-set-on-AED").textContent()) ?? "").replace(/^Set on /, "").trim();
    await expect(page.getByTestId("rate-set-on-SAR")).toHaveText("Not set: not offered on the public page");

    const visitor = await newPage(browser, baseURL);
    try {
      const errors = collectErrors(visitor);
      await openPublic(visitor, PATH);
      const converter = visitor.getByTestId("offer-converter");
      await expect(converter).toBeVisible();
      await expect(converter.getByTestId("convert-currency").getByRole("radio")).toHaveCount(1);
      await expect(converter.getByTestId("convert-currency").getByRole("radio", { name: "AED" })).toBeChecked();
      await expect(converter.getByTestId("convert-rate")).toHaveText(`1 AED = ₹22.75, set by our office on ${setOn}`);
      await expect(converter.getByTestId("convert-old-rate")).toHaveCount(0);

      await expect(async () => {
        await converter.getByTestId("convert-basic").fill("1500");
        await expect(converter.getByTestId("convert-total")).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 60_000 });
      await converter.getByTestId("convert-allowances").fill("200");
      await converter.getByTestId("convert-costs").fill("100");
      await expect(converter.getByTestId("convert-total")).toHaveText(/^AED\s?1,600\.00 a month$/);
      await expect(converter.getByTestId("convert-inr")).toHaveText("About ₹36,400 a month");

      // An amount that is not a number is refused at the field.
      await converter.getByTestId("convert-costs").fill("abc");
      await expect(converter.getByTestId("convert-costs")).toHaveAttribute("aria-invalid", "true");
      await expect(converter.getByTestId("convert-total")).toHaveCount(0);
      await converter.getByTestId("convert-costs").fill("100");
      await expect(converter.getByTestId("convert-inr")).toHaveText("About ₹36,400 a month");

      await settleForScan(visitor);
      await expectNoA11yViolations(visitor);
      expect(errors, errors.join("\n")).toEqual([]);
    } finally {
      await visitor.context().close();
    }
    expect(serverErrors()).toEqual([]);
  });

  test("finance is refused the admin page and a signed-out visitor is sent to sign in", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const finance = await newPage(browser, baseURL, "finance");
    try {
      await expect(finance.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
      await expect(adminNavItem(finance)).toHaveCount(0);
      expect([200, 403]).toContain((await finance.goto(ADMIN_PATH, { timeout: 180_000 }))?.status() ?? 0);
      await expect(finance.getByRole("heading", { level: 1, name: /don.t have access to this page/i })).toBeVisible();
      await expect(finance.getByTestId("offer-rates-form")).toHaveCount(0);
    } finally {
      await finance.context().close();
    }

    const visitor = await newPage(browser, baseURL);
    try {
      await visitor.goto(ADMIN_PATH, { timeout: 180_000 });
      await expect(visitor).toHaveURL(/\/sign-in/);
      await expect(visitor.getByTestId("offer-rates-form")).toHaveCount(0);
    } finally {
      await visitor.context().close();
    }
  });

  test("switched off: the page is not found and its links are gone; the admin page still works; back on again", async ({ page, browser, baseURL, request }) => {
    test.setTimeout(420_000);
    const staff = await newPage(browser, baseURL, "admin", ADMIN_PATH);
    try {
      setFlag("off");
      try {
        const res = await page.goto(PATH, { timeout: 180_000 });
        expect(res?.status()).toBe(404);
        await expect(page.getByRole("heading", { level: 1, name: H1 })).toHaveCount(0);
        await expect(page.getByTestId("offer-checker")).toHaveCount(0);

        await openPublic(page, "/before-you-fly");
        await expect(page.getByRole("contentinfo")).toBeVisible();
        await expect(footerLink(page)).toHaveCount(0);
        await expect(page.getByTestId("before-you-fly-offer-check")).toHaveCount(0);
        await expect(page.locator(`a[href^="${PATH}"]`)).toHaveCount(0);

        await openPublic(page, "/safe-recruitment");
        await expect(page.getByTestId("offer-check-callout")).toHaveCount(0);

        const sitemap = await request.get("/sitemap.xml", { timeout: 180_000 });
        expect(await sitemap.text()).not.toContain("/check-my-offer<");

        await staff.goto(ADMIN_PATH, { timeout: 180_000 });
        await expect(staff.getByRole("heading", { level: 1, name: NAV_ITEM })).toBeVisible();
        await expect(staff.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
        await expect(adminNavItem(staff)).toHaveCount(0);
        await expect(staff.getByTestId("feature-off-notice")).toBeVisible();
        await expect(staff.getByTestId("offer-rates-form")).toBeVisible();
        await expect(staff.getByRole("link", { name: "Open the public page" })).toHaveCount(0);
      } finally {
        setFlag("reset");
      }

      await openPublic(page, PATH);
      await expect(page.getByRole("heading", { level: 1, name: H1 })).toBeVisible();
      await expect(footerLink(page)).toHaveAttribute("href", PATH);
      await staff.goto(ADMIN_PATH);
      await expect(adminNavItem(staff).first()).toBeVisible();
      await expect(staff.getByTestId("feature-off-notice")).toHaveCount(0);
    } finally {
      await staff.context().close();
    }
  });
});
