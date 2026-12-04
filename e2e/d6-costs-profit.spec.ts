import { readFile } from "node:fs/promises";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { chooseOption, dismissConsentBanner, expectVisibleKeyboardFocus, openDialog, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, missingCredentials, type Role } from "./support";

/**
 * Costs and profit per requirement (commercial.requirement_costs), desktop only:
 * - Setup: a client submits a requirement on the public form (no employer account) and an admin issues a manual
 *   INR 10,000 invoice to the seeded pending employer.
 * - Finance (commercial.reports + commercial.payments, no requirements.view) adds a cost from the report (validation
 *   keeps the typed values), sees it in All costs and By requirement (a loss, no margin), downloads the CSV (negative
 *   amounts stay numbers), counts the invoice on the finance page (profit and margin), edits the cost and removes
 *   and re-counts the invoice.
 * - An admin sees the cards above Internal notes on the requirement page and removes the cost.
 * - Operations staff (no commercial.reports) see no cards and are refused the report and its export.
 * - With the switch off the cards, tab and menu item are gone and the report and export answer 404; the switch is
 *   always turned back on.
 * The tests run in order in one worker and share the requirement and invoice made in beforeAll.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const PROFIT = "/admin/commercial/profit";
const UUID = /[0-9a-f-]{36}/;
const PAID_TO = "E2E Facebook ads";
// A 1x1 transparent PNG for the receipt upload.
const TEST_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/** YYYY-MM-DD today in the business time zone (Asia/Kolkata). */
function istToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP, acceptDownloads: true });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** Open a searchable select by its label, narrow it with the search box and pick an option. */
async function pickSearchable(page: Page, scope: Locator, label: string | RegExp, query: string, option: string | RegExp): Promise<void> {
  await scope.getByLabel(label).first().click();
  await page.locator("[cmdk-input]").last().fill(query);
  await page.getByRole("option", { name: option }).first().click();
}

const toast = (page: Page, text: string): Locator => page.locator("[data-sonner-toast]").filter({ hasText: text }).first();
const profitCard = (page: Page): Locator => page.getByRole("region", { name: "Profit", exact: true });
const costsCard = (page: Page): Locator => page.getByRole("region", { name: /^Costs \(\d+\)$/ });
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The cells of the profit card's row for one currency: Currency, Invoiced, Costs, Profit, Margin. */
function profitCells(page: Page, currency: string): Locator {
  return profitCard(page).getByRole("table", { name: "Profit by currency" }).getByRole("row").filter({ hasText: currency }).first().locator("td, th");
}

async function expectProfitRow(page: Page, values: { invoiced: string; costs: string; profit: string | RegExp; margin: string }): Promise<void> {
  const cells = profitCells(page, "INR");
  await expect(cells.nth(1)).toHaveText(values.invoiced);
  await expect(cells.nth(2)).toHaveText(values.costs);
  await expect(cells.nth(3)).toHaveText(values.profit);
  await expect(cells.nth(4)).toContainText(values.margin);
}

const shared = { code: "", title: "", invoiceNumber: "", requirementId: "", paidTo: "" };

test.describe("costs and profit per requirement", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: DESKTOP });
  // In order, in one worker: the tests share the requirement and invoice, and the switch test turns the feature off.
  test.describe.configure({ mode: "serial" });
  for (const role of ["finance", "admin", "ops"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
  test.skip(!process.env.E2E_ADMINOPS_PENDING_ORG_CHROMIUM_ID, "Buyer organisation not seeded (npm run db:seed:e2e)");

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(480_000);
    const id = unique();
    shared.title = `E2E Costs check ${id}`;
    shared.paidTo = `${PAID_TO} ${id}`;

    // 1. A client submits a workforce requirement on the public site (no employer account).
    const context = await browser.newContext({ baseURL, viewport: DESKTOP });
    const page = await context.newPage();
    const errors = watchServerErrors(page);
    await page.goto("/employers/request");
    await dismissConsentBanner(page);
    const form = page.locator("form").filter({ has: page.getByTestId("requirement-submit") });
    await form.getByLabel("Requirement title").fill(shared.title);
    await form.getByLabel("Role or trade").first().fill("TIG welder");
    await form.getByLabel("Number of positions").first().fill("2");
    await form.getByLabel("Company name").fill("E2E Costs Client (test)");
    await form.getByRole("textbox", { name: "Contact person", exact: true }).fill("E2E Client Contact");
    await form.getByLabel("Email", { exact: true }).fill(`client-${id}@example.test`);
    await form.getByRole("checkbox", { name: /may contact me about this requirement/ }).check();
    await page.getByTestId("requirement-submit").click();
    shared.code = ((await page.getByTestId("requirement-code").textContent({ timeout: 90_000 })) ?? "").trim();
    expect(shared.code).toMatch(/REQ/);
    await context.close();

    // 2. An admin issues a manual INR invoice of 10,000 (before tax) to the seeded pending employer.
    const admin = await pageAs(browser, baseURL, "admin", "/admin/commercial/invoices/new");
    const adminErrors = watchServerErrors(admin);
    const buyerName = "E2E Pending Employer (chromium, test)";
    const editor = admin.getByRole("form", { name: "New invoice" });
    await chooseOption(admin, "Buyer", buyerName, editor);
    await chooseOption(admin, "Currency", /INR/, editor);
    await editor.getByLabel("Description").first().fill(`Trade test support for ${shared.code} (E2E ${id})`);
    await editor.getByLabel("Unit price").first().fill("10000");
    await editor.getByRole("button", { name: "Save as draft" }).click();
    await admin.waitForURL(/\/admin\/commercial\/invoices\/[0-9a-f-]{36}$/, { timeout: 90_000 });
    const billing = admin.getByRole("form", { name: "Billing details" });
    if ((await billing.getByLabel("Legal name").inputValue()) === "") {
      await billing.getByLabel("Legal name").fill(`${buyerName} Pvt Ltd`);
      await billing.getByLabel("Billing email").fill(`billing-${id}@example.test`);
      await billing.getByLabel("Address").first().fill("Plot 7, Auto Nagar");
      await billing.getByLabel("City").fill("Visakhapatnam");
      await chooseOption(admin, "Country", /India/, billing);
      await chooseOption(admin, "GST state code", /^37 /, billing);
      await chooseOption(admin, "Billing currency", /INR/, billing);
      await billing.getByRole("button", { name: "Save billing details" }).click();
      await expect(toast(admin, "saved")).toBeVisible();
    }
    await admin.getByRole("button", { name: "Issue invoice" }).click();
    await admin.getByRole("alertdialog").getByRole("button", { name: "Issue invoice" }).click();
    const heading = admin.getByRole("heading", { level: 1, name: /^Invoice VSG\// });
    await expect(heading).toBeVisible();
    shared.invoiceNumber = ((await heading.textContent()) ?? "").replace("Invoice ", "").trim();
    expect(shared.invoiceNumber).toMatch(/^VSG\//);
    await admin.context().close();
    expect([...errors(), ...adminErrors()]).toEqual([]);
  });

  test("finance: the report, its tab and menu item, layout and accessibility", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "finance", PROFIT);
    await expect(page.getByRole("heading", { level: 1, name: "Costs and profit" })).toBeVisible();
    const views = page.getByRole("navigation", { name: "Report views" });
    for (const name of ["By requirement", "By employer", "All costs"]) await expect(views.getByRole("link", { name })).toBeVisible();
    await expect(views.getByRole("link", { name: "By requirement" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("navigation", { name: "Revenue and billing sections" }).getByRole("link", { name: "Costs and profit" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("list", { name: "Business" }).getByRole("link", { name: "Costs and profit" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Totals by currency" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
    await expectVisibleKeyboardFocus(page);
    expect(serverErrors()).toEqual([]);
  });

  test("finance adds a cost from the report, sees it in every view and downloads the CSV", async ({ page }) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "finance", PROFIT);
    const dialog = page.getByRole("dialog");

    await test.step("the add form explains a refused amount and keeps what was typed", async () => {
      await openDialog(page, page.getByRole("button", { name: "Add a cost" }));
      await expect(dialog.getByRole("heading", { name: "Add a cost" })).toBeVisible();
      await pickSearchable(page, dialog, "Requirement", shared.code, new RegExp(`^${escape(shared.code)} · `));
      await dialog.getByLabel(/^Date paid/).fill(istToday());
      await chooseOption(page, /^What for/, "Advertising", dialog);
      await dialog.getByLabel(/^Amount/).fill("12.345");
      await pickSearchable(page, dialog, /^Currency/, "INR", /INR/);
      await dialog.getByLabel(/^Paid to/).fill(shared.paidTo);
      await dialog.getByRole("button", { name: "Save cost" }).click();
      await expect(dialog.getByLabel(/^Amount/)).toHaveAttribute("aria-invalid", "true");
      await expect(dialog.getByLabel(/^Amount/)).toHaveAccessibleDescription(/Use at most 2 decimal places for this currency/);
      await expect(dialog.getByLabel(/^Amount/)).toHaveValue("12.345");
      await expect(dialog.getByLabel(/^Paid to/)).toHaveValue(shared.paidTo);
      await expect(dialog.getByLabel(/^Date paid/)).toHaveValue(istToday());
      await expect(dialog.getByLabel(/^What for/)).toContainText("Advertising");
      await expect(dialog.getByLabel("Requirement").first()).toContainText(shared.code);
      await expectNoA11yViolations(page, { include: ['[role="dialog"]'] });
    });

    await test.step("with a valid amount and a receipt the cost is added", async () => {
      await dialog.getByLabel(/^Amount/).fill("2500");
      await dialog.getByLabel("Receipt: Choose file").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TEST_PNG });
      await expect(dialog.getByRole("button", { name: "Remove receipt.png" })).toBeVisible({ timeout: 30_000 });
      await dialog.getByRole("button", { name: "Save cost" }).click();
      await expect(toast(page, "Cost added.")).toBeVisible();
      await expect(dialog).toBeHidden();
    });

    await test.step("All costs shows the line with its receipt", async () => {
      await page.goto(`${PROFIT}?view=costs&q=${encodeURIComponent(shared.code)}`);
      await expect(page.getByRole("navigation", { name: "Report views" }).getByRole("link", { name: "All costs" })).toHaveAttribute("aria-current", "page");
      const row = page.getByRole("table", { name: "Cost lines" }).getByRole("row").filter({ hasText: shared.paidTo });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("₹2,500.00");
      await expect(row).toContainText("Advertising");
      await expect(row).toContainText(shared.code);
      await expect(row.getByRole("link", { name: `Receipt for the cost paid to ${shared.paidTo}` })).toHaveAttribute("href", /^\/api\/v1\/files\//);
    });

    const requirementRow = page.getByRole("table", { name: "Profit by requirement" }).getByRole("row").filter({ hasText: shared.code });
    await test.step("By requirement shows the cost as a loss with no margin", async () => {
      await page.goto(PROFIT);
      await expect(requirementRow).toHaveCount(1);
      const cells = requirementRow.locator("td, th");
      await expect(cells.nth(1)).toHaveText("INR");
      await expect(cells.nth(3)).toHaveText("₹2,500.00");
      await expect(cells.nth(4)).toHaveText("-₹2,500.00 (loss)");
      await expect(cells.nth(5)).toContainText("—");
      await expect(cells.nth(5)).toContainText("No margin");
    });

    await test.step("the CSV keeps losses as numbers", async () => {
      const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.getByRole("link", { name: "Download CSV" }).click()]);
      expect(download.suggestedFilename()).toMatch(/^venkat-sai-profit-by-requirement-\d{4}-\d{2}-\d{2}\.csv$/);
      const csv = await readFile((await download.path())!, "utf8");
      expect(csv.charCodeAt(0)).toBe(0xfeff);
      const [header] = csv.slice(1).split(/\r?\n/);
      expect(header).toContain("Invoiced before tax");
      const line = csv.split(/\r?\n/).find((l) => l.includes(shared.code));
      expect(line, "the requirement has a CSV row").toBeTruthy();
      expect(line).toContain("-2500.00");
      expect(line).not.toContain("'-2500.00");
    });

    await test.step("the row opens the finance view of the requirement", async () => {
      await requirementRow.getByRole("link", { name: `Open costs and profit of ${shared.code}` }).click();
      await page.waitForURL(new RegExp(`${PROFIT}/requirements/${UUID.source}$`), { timeout: 90_000 });
      shared.requirementId = new URL(page.url()).pathname.split("/").pop()!;
      await expect(page.getByRole("heading", { level: 1, name: shared.title })).toBeVisible();
    });
    expect(serverErrors()).toEqual([]);
  });

  test("finance counts the invoice: profit and margin follow costs and invoices", async ({ page }) => {
    test.skip(!shared.requirementId, "Needs the cost added by the previous test");
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "finance", `${PROFIT}/requirements/${shared.requirementId}`);
    await expect(page.getByRole("heading", { level: 1, name: shared.title })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open requirement" })).toHaveCount(0);
    await expect(profitCard(page)).toBeVisible();
    await expect(costsCard(page)).toHaveAccessibleName("Costs (1)");
    await expectProfitRow(page, { invoiced: "₹0.00", costs: "₹2,500.00", profit: "-₹2,500.00 (loss)", margin: "—" });

    const countInvoice = async () => {
      // A <details> disclosure: it stays open after an earlier count, so only open it when it is closed.
      const disclosure = profitCard(page).locator("details");
      if (!(await disclosure.evaluate((el) => (el as HTMLDetailsElement).open))) await disclosure.getByText("Count an invoice for this requirement").click();
      const form = page.getByTestId("count-invoice-form");
      await pickSearchable(page, form, /^Invoice/, shared.invoiceNumber, new RegExp(`^${escape(shared.invoiceNumber)} · `));
      await form.getByRole("button", { name: "Count invoice" }).click();
      await expect(toast(page, "Invoice counted for this requirement.")).toBeVisible();
    };
    const counted = profitCard(page).getByRole("listitem").filter({ hasText: shared.invoiceNumber });

    await test.step("counting the invoice turns the loss into a profit", async () => {
      await countInvoice();
      await expectProfitRow(page, { invoiced: "₹10,000.00", costs: "₹2,500.00", profit: "₹7,500.00", margin: "75.0%" });
      await expect(counted).toBeVisible();
      await expect(counted).toContainText("₹10,000.00 before tax");
      await expect(counted.locator('[data-slot="status-badge"]')).toBeVisible();
    });

    await test.step("editing the cost updates profit and margin", async () => {
      await openDialog(page, costsCard(page).getByRole("button", { name: `Edit cost paid to ${shared.paidTo}` }));
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Edit cost" })).toBeVisible();
      await expect(dialog.getByLabel(/^Amount/)).toHaveValue("2500.00");
      await expect(dialog.getByRole("button", { name: "Remove receipt.png" })).toBeVisible();
      await dialog.getByLabel(/^Amount/).fill("3000");
      await dialog.getByRole("button", { name: "Save cost" }).click();
      await expect(toast(page, "Cost updated.")).toBeVisible();
      await expect(dialog).toBeHidden();
      await expectProfitRow(page, { invoiced: "₹10,000.00", costs: "₹3,000.00", profit: "₹7,000.00", margin: "70.0%" });
      await expect(costsCard(page).getByRole("link", { name: `Receipt for the cost paid to ${shared.paidTo}` })).toBeVisible();
    });

    await test.step("removing the invoice brings the loss back; it can be counted again", async () => {
      await counted.getByRole("button", { name: `Remove ${shared.invoiceNumber} from this requirement` }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Remove invoice" }).click();
      await expect(toast(page, "Invoice removed from this requirement.")).toBeVisible();
      await expect(counted).toHaveCount(0);
      await expectProfitRow(page, { invoiced: "₹0.00", costs: "₹3,000.00", profit: "-₹3,000.00 (loss)", margin: "—" });
      await countInvoice();
      await expect(counted).toBeVisible();
      await expectProfitRow(page, { invoiced: "₹10,000.00", costs: "₹3,000.00", profit: "₹7,000.00", margin: "70.0%" });
    });
    expect(serverErrors()).toEqual([]);
  });

  test("admin sees the cards above Internal notes and removes the cost", async ({ page }) => {
    test.skip(!shared.requirementId, "Needs the requirement from the earlier tests");
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", `/admin/requirements/${shared.requirementId}`);
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(escape(shared.title)) })).toBeVisible();
    const notes = page.getByRole("region", { name: "Internal notes" });
    await expect(profitCard(page)).toBeVisible();
    await expect(costsCard(page)).toBeVisible();
    await expect(notes).toBeVisible();
    const [profitBox, costsBox, notesBox] = await Promise.all([profitCard(page).boundingBox(), costsCard(page).boundingBox(), notes.boundingBox()]);
    expect(profitBox!.y).toBeLessThan(costsBox!.y);
    expect(costsBox!.y).toBeLessThan(notesBox!.y);

    await costsCard(page).getByRole("button", { name: `Remove cost paid to ${shared.paidTo}` }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove cost" }).click();
    await expect(toast(page, "Cost removed.")).toBeVisible();
    await expect(costsCard(page)).toHaveAccessibleName("Costs (0)");
    await expect(costsCard(page).getByText("No costs yet")).toBeVisible();
    await expectProfitRow(page, { invoiced: "₹10,000.00", costs: "₹0.00", profit: "₹10,000.00", margin: "100.0%" });
    // Scoped to the page content: the shared top bar's bell shows "9+" while its name says the exact count (not this
    // feature), and the toast is still fading out.
    await expectNoA11yViolations(page, { include: ["main"] });
    expect(serverErrors()).toEqual([]);
  });

  test("operations staff without revenue reports see no cards and are refused the report and export", async ({ page }) => {
    test.skip(!shared.requirementId, "Needs the requirement from the earlier tests");
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", `/admin/requirements/${shared.requirementId}`);
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(escape(shared.title)) })).toBeVisible();
    await expect(page.getByRole("region", { name: "Internal notes" })).toBeVisible();
    await expect(profitCard(page)).toHaveCount(0);
    await expect(costsCard(page)).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Costs and profit" })).toHaveCount(0);
    expect((await page.goto(PROFIT))?.status()).toBe(403);
    expect((await page.request.get(`${PROFIT}/export?view=requirements`)).status()).toBe(403);
    expect(serverErrors()).toEqual([]);
  });

  test("finance gets the not-found view for unknown and invalid requirement ids", async ({ page }) => {
    test.setTimeout(240_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "finance", PROFIT);
    // The page's loading skeleton streams first, so an unknown id shows the not-found view (as for every admin record
    // page with a loading boundary) rather than a 404 status; the layout above it already refused 403 and 404 cases.
    for (const id of ["00000000-0000-4000-8000-000000000000", "not-a-requirement"]) {
      const response = await page.goto(`${PROFIT}/requirements/${id}`);
      expect(response?.status(), id).toBeLessThan(500);
      await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that page" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Profit", exact: true })).toHaveCount(0);
    }
    expect(serverErrors()).toEqual([]);
  });

  test("switching the feature off hides the cards, tab and menu item and closes the report", async ({ page }) => {
    test.skip(!shared.requirementId, "Needs the requirement from the earlier tests");
    test.setTimeout(360_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", "/admin/settings/modules");
    const requirementPath = `/admin/requirements/${shared.requirementId}`;
    const toggle = page.getByTestId("toggle-commercial.requirement_costs");
    const setSwitch = async (on: boolean) => {
      await page.goto("/admin/settings/modules");
      await expect(toggle).toHaveAttribute("aria-label", /^Costs and profit per requirement/);
      if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
        await toggle.click();
        await expect(page.getByText(new RegExp(`^Costs and profit per requirement .* switched ${on ? "on" : "off"}$`))).toBeVisible();
      }
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-checked", String(on));
    };

    try {
      await setSwitch(false);
      await page.goto(requirementPath);
      await expect(page.getByRole("region", { name: "Internal notes" })).toBeVisible();
      await expect(profitCard(page)).toHaveCount(0);
      await expect(costsCard(page)).toHaveCount(0);
      await page.goto("/admin/commercial/invoices");
      await expect(page.getByRole("navigation", { name: "Revenue and billing sections" }).getByRole("link", { name: "Invoices", exact: true })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Revenue and billing sections" }).getByRole("link", { name: "Costs and profit" })).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Costs and profit" })).toHaveCount(0);
      expect((await page.goto(PROFIT))?.status()).toBe(404);
      expect((await page.request.get(`${PROFIT}/export?view=requirements`)).status()).toBe(404);
    } finally {
      await setSwitch(true);
    }
    await page.goto(requirementPath);
    await expect(profitCard(page)).toBeVisible();
    await expect(costsCard(page)).toBeVisible();
    expect(serverErrors()).toEqual([]);
  });
});
