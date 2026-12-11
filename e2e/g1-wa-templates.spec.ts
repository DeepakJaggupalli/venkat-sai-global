import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { signInAs, watchServerErrors } from "./admin-ops-helpers";
import { switchFeature } from "./d2-family-contacts-helpers";
import { batchRecipients, cleanupWaData, optOutsFor, seedWaData, whatsappOpenLogs, type WaData } from "./g1-wa-templates-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type A11yOptions, type Role } from "./support";
import { waitForAnimations } from "./talent-helpers";

/**
 * WhatsApp templates and send to many (ops.whatsapp_batches), desktop only:
 * - Templates (Super Admin): the six standard templates are listed; an own template with English and Telugu text is
 *   saved after an unknown placeholder ({salary}) is refused inline; Hindi shows as not offered.
 * - Opt-outs: a number is added on the Opt-outs page; the CV with that number is left out of the next batch.
 * - Batch from a poster's matches: "WhatsApp many" lists 3 people (the opted-out one disabled), Job alert in Telugu
 *   (country prefilled in Telugu, STOP line in the preview). The queue never holds a number; the open route answers 303
 *   to wa.me with the filled message and logs the reveal. One person is marked Sent, the other Skip > Replied STOP
 *   (scope all), which lands on the Opt-outs page. The CV page card shows the message; the batch is closed and a
 *   follow-up batch starts with the 1 person sent to.
 * - Batch from a booking slot (Operations Manager): Trade test reminder in English with venue, date, time and the
 *   entry pass link; the CV card of the same number shows both messages.
 * - Applicants filter: "WhatsApp these" shows only with a filter and the batch names the filter.
 * - Refusals: the Operations Manager sees the library read-only and cannot add templates; the Content Manager is
 *   refused the pages and the open route.
 * - Switch off: pages and the open route are not found, the menu item, CV card and "WhatsApp many" are gone (the switch
 *   is always turned back on).
 * Sources are seeded (g1-wa-templates-helpers.ts); afterAll removes them and the batches, template and opt-outs made here.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const WHATSAPP = "/admin/whatsapp";
const TEMPLATES = `${WHATSAPP}/templates`;
const OPT_OUTS = `${WHATSAPP}/opt-outs`;
const BATCH_URL = /\/admin\/whatsapp\/([0-9a-f-]{36})$/;
const STANDARD_TITLES = ["Interview invite", "Trade test reminder", "Documents needed", "Medical or visa update", "Ticket ready", "Job alert"];

type Catalogue = Record<string, string>;
const catalogue = (locale: string): Catalogue =>
  JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, "worker-whatsapp.json"), "utf8")) as Catalogue;
const TE_STOP = catalogue("te")["footer.stop"]!;

/** What the app writes for the message language (rules.ts dateText / timeText, family-contacts countryLabel). */
const dateText = (iso: string): string =>
  new Intl.DateTimeFormat("en-IN-u-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00.000Z`));
const timeText = (hhmm: string): string => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Intl.DateTimeFormat("en-IN-u-nu-latn", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "UTC" }).format(new Date(Date.UTC(1970, 0, 1, h!, m!)));
};
const TE_UAE = new Intl.DisplayNames(["te-IN"], { type: "region", fallback: "none" }).of("AE")!;
const masked = (phone: string): string => `${phone.slice(0, 3)} ******${phone.slice(-4)}`;

const startedAt = new Date();
let data: WaData | null = null;
const batchIds: string[] = [];
let templateTitle: string | null = null;
let posterBatch: { id: string; title: string } | null = null;
let slotBatch: { id: string; title: string } | null = null;
/** The open route of a person still to send in the slot batch (refusal and switch-off checks). */
let slotOpenHref: string | null = null;

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/**
 * Pages are scanned inside <main>: the shared top bar is not this feature's markup (its notification bell shows "9+"
 * while its name says the exact count, which axe reports once other specs have left more than nine unread).
 */
const MAIN: A11yOptions = { include: ["main#main-content"] };

/** Axe on a settled page: toasts gone (they fade over the content) and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = MAIN): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

/** The origin absoluteUrl() uses (APP_URL): robots.txt names it. Links in batches must be on it. */
async function appOrigin(page: Page): Promise<string> {
  const robots = await (await page.request.get("/robots.txt")).text();
  const host = /^Host:\s*(\S+)/im.exec(robots)?.[1];
  if (!host) throw new Error("robots.txt has no Host line");
  return new URL(host).origin;
}

const peopleList = (page: Page): Locator => page.getByTestId("whatsapp-people").getByRole("listitem");
const personItem = (page: Page, name: string): Locator => peopleList(page).filter({ hasText: name });
const queueRow = (page: Page, name: string): Locator => page.getByTestId("whatsapp-queue-table").getByRole("row").filter({ hasText: name });
const preview = (page: Page): Locator => page.getByTestId("whatsapp-message-preview");
const navLink = (page: Page): Locator => page.getByRole("navigation").getByRole("link", { name: "WhatsApp messages", exact: true });

async function chooseTemplate(page: Page, title: string): Promise<void> {
  await page.getByRole("combobox", { name: /^Template/ }).click();
  await page.getByRole("option", { name: title, exact: true }).click();
  await expect(page.getByRole("combobox", { name: /^Template/ })).toHaveText(title);
}

/** Press Create batch and return the new batch id (the queue page). */
async function createBatch(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Create batch" }).click();
  await page.waitForURL(BATCH_URL, { timeout: 60_000 });
  const id = BATCH_URL.exec(new URL(page.url()).pathname)![1]!;
  batchIds.push(id);
  return id;
}

/** The open route of a queue row (a plain link; never followed in the browser: it goes to wa.me). */
async function openHrefOf(page: Page, name: string, batchId: string): Promise<string> {
  const link = queueRow(page, name).getByRole("link", { name: /^Open WhatsApp/ });
  const href = await link.getAttribute("href");
  expect(href).toMatch(new RegExp(`^/admin/whatsapp/${batchId}/open/[0-9a-f-]{36}$`));
  return href!;
}

/** GET the open route without following the redirect: 303 to wa.me/<digits>?text=… Returns the decoded message. */
async function openChat(page: Page, href: string, phone: string): Promise<string> {
  const res = await page.request.get(href, { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const location = res.headers()["location"] ?? "";
  expect(location.startsWith(`https://wa.me/${phone.replace(/\D/g, "")}?text=`), location.slice(0, 40)).toBe(true);
  return new URL(location).searchParams.get("text") ?? "";
}

async function markSent(page: Page, name: string): Promise<void> {
  await queueRow(page, name).getByRole("button", { name: /^Sent to/ }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Marked as sent." })).toBeVisible();
}

test.describe("WhatsApp templates and send to many", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(
    !hasCredentials("admin") || !hasCredentials("ops") || !hasCredentials("content"),
    `${missingCredentials("admin")} / ${missingCredentials("ops")} / ${missingCredentials("content")}`,
  );
  test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature("ops.whatsapp_batches", true);
    data = await seedWaData();
  });

  test.afterAll(async () => {
    await switchFeature("ops.whatsapp_batches", true);
    await cleanupWaData(data, { batchIds, templateTitle, since: startedAt });
  });

  test("template library: standard templates and our own with a placeholder check", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const page = await pageAs(browser, baseURL, "admin", TEMPLATES);
    const errors = watchServerErrors(page);
    await expect(page.getByRole("heading", { level: 1, name: "WhatsApp templates" })).toBeVisible();
    const rows = page.getByTestId("whatsapp-template-row");
    for (const title of STANDARD_TITLES) await expect(rows.filter({ has: page.getByText(title, { exact: true }) }).first()).toBeVisible();
    await expectAccessible(page);

    await page.getByRole("link", { name: "New template" }).click();
    await page.waitForURL(`**${TEMPLATES}/new`);
    const form = page.getByTestId("whatsapp-template-form");
    templateTitle = `E2E walk-in ${data!.tag}`;
    await form.getByRole("textbox", { name: "Title", exact: true }).fill(templateTitle);
    const english = form.getByLabel("English text");
    await english.fill("Hello {name}, walk-in interview for {job}.\nDate: {date}\nPlace: {venue}\nSalary: {salary}");
    await form.getByLabel("Telugu text").fill("నమస్తే {name}, {job} కోసం వాక్-ఇన్ ఇంటర్వ్యూ.\nతేదీ: {date}\nస్థలం: {venue}");
    await form.getByRole("button", { name: "Save template" }).click();
    await expect(form.getByText("Unknown placeholder {salary}. Use only the placeholders listed.").first()).toBeVisible();
    await expect(english).toHaveAttribute("aria-invalid", "true");
    // The refused save keeps what was typed (React resets uncontrolled fields after an action).
    await expect(form.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(templateTitle);

    await english.fill("Hello {name}, walk-in interview for {job}.\nDate: {date}\nPlace: {venue}");
    await form.getByRole("button", { name: "Save template" }).click();
    await page.waitForURL((url) => url.pathname === TEMPLATES, { timeout: 60_000 });
    const own = rows.filter({ hasText: templateTitle });
    await expect(own).toHaveCount(1);
    const languages = own.getByRole("list", { name: "Languages" });
    await expect(languages.getByRole("listitem").filter({ hasText: "Hindi" })).toHaveText(/Hindi: no text/);
    await expect(languages.getByRole("listitem").filter({ hasText: "English" })).not.toContainText("no text");
    await expect(languages.getByRole("listitem").filter({ hasText: "Telugu" })).not.toContainText("no text");
    expect(errors()).toEqual([]);
  });

  test("opt-outs: a number added on the Opt-outs page", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const page = await pageAs(browser, baseURL, "admin", OPT_OUTS);
    const errors = watchServerErrors(page);
    await expect(page.getByRole("heading", { level: 1, name: "WhatsApp opt-outs" })).toBeVisible();
    await page.getByTestId("whatsapp-opt-out-add").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Mobile number").fill(data!.cvOptedOut.phone);
    await dialog.getByRole("button", { name: "Add to the list" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("whatsapp-opt-out-list")).toContainText(masked(data!.cvOptedOut.phone));
    expect(await optOutsFor([data!.cvOptedOut.phone], startedAt)).toEqual([{ scope: "all", reason: "asked", phone_masked: masked(data!.cvOptedOut.phone) }]);
    await expectAccessible(page);
    expect(errors()).toEqual([]);
  });

  test("poster matches: a Telugu job alert batch, the queue, the open route, Sent and STOP, close and follow-up", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const d = data!;
    const page = await pageAs(browser, baseURL, "admin", `/admin/requirements/posters/${d.poster.id}/matches`);
    const errors = watchServerErrors(page);
    const origin = await appOrigin(page);

    await expect(page.getByRole("heading", { level: 1, name: "Matching CVs (3)" })).toBeVisible();
    await page.getByRole("link", { name: "WhatsApp many" }).click();
    await page.waitForURL((url) => url.pathname === `${WHATSAPP}/new` && url.searchParams.get("from") === `poster:${d.poster.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "New WhatsApp batch" })).toBeVisible();
    // The source is named once after its kind ("Poster matches: <title>"), linking to the matches page.
    await expect(page.locator("main")).toContainText(`Poster matches: ${d.poster.title}`);
    await expect(page.getByRole("link", { name: d.poster.title, exact: true })).toBeVisible();

    // The three matches, newest first; the opted-out number cannot be ticked.
    await expect(peopleList(page)).toHaveCount(3);
    await expect(peopleList(page).first()).toContainText(d.cvSent.name);
    await expect(personItem(page, d.cvOptedOut.name)).toHaveAttribute("data-excluded", "true");
    await expect(personItem(page, d.cvOptedOut.name)).toContainText("Opted out");
    await expect(page.getByRole("checkbox", { name: new RegExp(d.cvOptedOut.name) })).toBeDisabled();
    await expect(page.getByRole("checkbox", { name: new RegExp(d.cvSent.name) })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: new RegExp(d.cvStop.name) })).toBeChecked();
    await expect(page.getByTestId("whatsapp-left-out")).toContainText("Opted out: 1");
    await expect(page.locator("main")).not.toContainText(d.cvSent.phone.slice(3));
    await expectAccessible(page);

    await chooseTemplate(page, "Job alert");
    await page.getByRole("radio", { name: "Telugu" }).click();
    await expect(page.getByRole("radio", { name: "Telugu" })).toBeChecked();
    await expect(page.getByRole("textbox", { name: "Country", exact: true })).toHaveValue(TE_UAE);
    await expect(page.getByRole("textbox", { name: "Job", exact: true })).toHaveValue(d.poster.title);
    // A draft poster has no public page: the link is ours to give (it must be on our own website).
    await expect(page.getByRole("textbox", { name: "Link", exact: true })).toHaveValue("");
    await page.getByRole("textbox", { name: "Link", exact: true }).fill(`${origin}/jobs`);
    const title = `E2E job alert ${d.tag}`;
    await page.getByLabel("Batch title").fill(title);
    await expect(preview(page)).toContainText(`Preview for ${d.cvSent.firstName}`);
    await expect(preview(page)).toContainText(TE_UAE);
    await expect(preview(page)).toContainText(TE_STOP);
    const batchId = await createBatch(page);
    posterBatch = { id: batchId, title };

    // The queue: two people to send, no number anywhere in the page.
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByTestId("whatsapp-queue-progress")).toHaveText("0 of 2 done (sent 0, skipped 0)");
    await expect(page.getByTestId("whatsapp-batch-left-out")).toContainText("Opted out: 1");
    await expect(page.getByTestId("whatsapp-queue-table").getByRole("row")).toHaveCount(3);
    const html = await page.content();
    for (const phone of [d.cvSent.phone, d.cvStop.phone, d.cvOptedOut.phone]) expect(html.includes(phone.slice(3)), "a seeded number is in the page").toBe(false);
    await expectAccessible(page);

    const href = await openHrefOf(page, d.cvSent.name, batchId);
    const text = await openChat(page, href, d.cvSent.phone);
    expect(text).toContain(`నమస్తే ${d.cvSent.firstName}`);
    expect(text).toContain(d.poster.title);
    expect(text).toContain(TE_UAE);
    expect(text).toContain(`${origin}/jobs`);
    expect(text.endsWith(TE_STOP)).toBe(true);
    expect(await whatsappOpenLogs(d.cvSent.id, "WhatsApp: Job alert")).toBe(1);

    // Row 1 sent, row 2 replied STOP (all messages).
    await page.reload();
    await expect(queueRow(page, d.cvSent.name)).toContainText("Chat opened by");
    await markSent(page, d.cvSent.name);
    await expect(page.getByTestId("whatsapp-queue-progress")).toHaveText("1 of 2 done (sent 1, skipped 0)");
    await queueRow(page, d.cvStop.name).getByRole("button", { name: /^Skip/ }).click();
    await page.getByRole("menuitem", { name: "Replied STOP or asked us to stop" }).click();
    const stop = page.getByRole("alertdialog");
    await expect(stop).toContainText(`${d.cvStop.name} asked us to stop`);
    await stop.getByRole("radio", { name: "All WhatsApp messages" }).click();
    await stop.getByRole("button", { name: "Skip and record opt-out" }).click();
    await expect(stop).toBeHidden();
    await expect(page.getByTestId("whatsapp-queue-progress")).toHaveText("2 of 2 done (sent 1, skipped 1)");
    expect(await batchRecipients(batchId)).toEqual([
      { status: "sent", skip_reason: null, opened: true },
      { status: "skipped", skip_reason: "opted_out", opened: false },
    ]);

    await page.goto(OPT_OUTS);
    const stopRow = page.getByTestId("whatsapp-opt-out-list").getByRole("row").filter({ hasText: masked(d.cvStop.phone) });
    await expect(stopRow).toContainText("All WhatsApp messages");
    await expect(stopRow).toContainText("Replied STOP");

    await page.goto(`/admin/cv-submissions/${d.cvSent.id}`);
    const card = page.getByTestId("whatsapp-cv-card");
    await expect(card).toContainText(title);
    await expect(card).toContainText("Job alert (Telugu)");

    // Close the batch: it moves to the Closed tab; a follow-up batch starts with the person sent to.
    await page.goto(`${WHATSAPP}/${batchId}`);
    await page.getByTestId("whatsapp-close-batch").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Close batch" }).click();
    await expect(page.getByTestId("whatsapp-close-batch")).toHaveCount(0);
    await page.goto(`${WHATSAPP}?tab=closed&q=${encodeURIComponent(d.tag)}`);
    await expect(page.getByTestId("whatsapp-batch-list")).toContainText(title);
    await page.goto(`${WHATSAPP}?tab=open&q=${encodeURIComponent(d.tag)}`);
    await expect(page.getByTestId("whatsapp-batch-list")).toHaveCount(0);

    await page.goto(`${WHATSAPP}/${batchId}`);
    await page.getByRole("link", { name: "Start a follow-up batch" }).click();
    await page.waitForURL((url) => url.searchParams.get("from") === `batch:${batchId}`);
    await expect(peopleList(page)).toHaveCount(1);
    await expect(peopleList(page).first()).toContainText(d.cvSent.name);
    // The suggested template is the batch's own (Job alert), which this number got just now.
    await expect(peopleList(page).first()).toContainText("Got this template recently");
    expect(errors()).toEqual([]);
  });

  test("booking slot: a trade test reminder with venue, date, time and the entry pass", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const d = data!;
    const page = await pageAs(browser, baseURL, "ops", `/admin/bookings/${d.slot.id}`);
    const errors = watchServerErrors(page);
    await page.getByRole("link", { name: "WhatsApp everyone booked" }).click();
    await page.waitForURL((url) => url.searchParams.get("from") === `slot:${d.slot.id}`);
    await expect(peopleList(page)).toHaveCount(2);
    await chooseTemplate(page, "Trade test reminder");
    await expect(page.getByRole("radio", { name: "English" })).toBeChecked();
    await expect(page.getByRole("textbox", { name: "Place", exact: true })).toHaveValue(d.slot.venue);
    await expect(preview(page)).toContainText(d.slot.venue);
    await expect(preview(page)).toContainText(dateText(d.slot.date));
    await expect(preview(page)).toContainText(timeText(d.slot.startTime));
    await expect(preview(page)).toContainText("[entry pass link]");
    const title = `E2E trade test reminder ${d.tag}`;
    await page.getByLabel("Batch title").fill(title);
    const batchId = await createBatch(page);
    slotBatch = { id: batchId, title };
    await expect(page.locator("main")).toContainText(`Trade test reminder · English · People booked on a slot: ${d.slot.code} · ${d.slot.title} (${d.slot.date})`);
    await expect(page.getByTestId("whatsapp-queue-progress")).toHaveText("0 of 2 done (sent 0, skipped 0)");

    slotOpenHref = await openHrefOf(page, d.bookingOther.name, batchId);
    const text = await openChat(page, slotOpenHref, d.bookingOther.phone);
    expect(text).toContain(`Hello ${d.bookingOther.firstName}`);
    expect(text).toContain(d.slot.venue);
    expect(text).toMatch(/\/book\/pass\/\S+/);
    expect(text).not.toContain(catalogue("en")["footer.stop"]!);
    expect(await whatsappOpenLogs(d.bookingOther.id, "WhatsApp: Trade test reminder")).toBe(1);

    // The booking with the CV's number is marked sent: the CV card lists both messages to that number.
    await markSent(page, d.bookingSameNumber.name);
    await expect(page.getByTestId("whatsapp-queue-progress")).toHaveText("1 of 2 done (sent 1, skipped 0)");
    await page.goto(`/admin/cv-submissions/${d.cvSent.id}`);
    const card = page.getByTestId("whatsapp-cv-card");
    await expect(card).toContainText(title);
    await expect(card).toContainText(posterBatch!.title);
    expect(errors()).toEqual([]);
  });

  test("Applicants list: 'WhatsApp these' needs a filter and the batch names it", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const d = data!;
    const page = await pageAs(browser, baseURL, "ops", "/admin/cv-submissions");
    const errors = watchServerErrors(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "WhatsApp these" })).toHaveCount(0);

    await page.goto(`/admin/cv-submissions?trade=${d.category.id}&q=${encodeURIComponent(d.tag)}`);
    await page.getByRole("link", { name: "WhatsApp these" }).click();
    await page.waitForURL((url) => url.searchParams.get("from") === "cv_filter" && url.searchParams.get("trade") === d.category.id);
    const label = `Applicants list filter: ${d.category.name}, with a search`;
    await expect(page.locator("main")).toContainText(label);
    await expect(peopleList(page)).toHaveCount(3);
    await chooseTemplate(page, "Documents needed");
    await expect(personItem(page, d.cvStop.name)).toContainText("Opted out");
    await expect(personItem(page, d.cvOptedOut.name)).toContainText("Opted out");
    await expect(page.getByRole("checkbox", { name: new RegExp(d.cvSent.name) })).toBeChecked();
    await page.getByRole("textbox", { name: "Note", exact: true }).fill("A clear copy of your passport");
    await page.getByLabel("Batch title").fill(`E2E documents ${d.tag}`);
    await expect(preview(page)).toContainText(d.cvSent.code);
    await createBatch(page);
    await expect(page.locator("main")).toContainText(label);
    await expect(page.getByTestId("whatsapp-batch-left-out")).toContainText("Opted out: 2");
    await expect(page.getByTestId("whatsapp-queue-progress")).toHaveText("0 of 1 done (sent 0, skipped 0)");
    expect(errors()).toEqual([]);
  });

  test("permissions: read-only library without notifications.templates; refused without candidates.manage", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const ops = await pageAs(browser, baseURL, "ops", TEMPLATES);
    const opsErrors = watchServerErrors(ops);
    await expect(ops.getByRole("heading", { level: 1, name: "WhatsApp templates" })).toBeVisible();
    await expect(ops.getByRole("link", { name: "New template" })).toHaveCount(0);
    await expect(ops.getByRole("link", { name: /^Edit/ })).toHaveCount(0);
    await expect(ops.getByText("Show the English text").first()).toBeVisible();
    expect((await ops.goto(`${TEMPLATES}/new`))?.status()).toBe(403);
    expect((await ops.goto(`${TEMPLATES}/job_alert`))?.status()).toBe(403);
    expect(opsErrors()).toEqual([]);

    const content = await pageAs(browser, baseURL, "content", "/admin");
    expect((await content.goto(WHATSAPP))?.status()).toBe(403);
    expect((await content.goto(TEMPLATES))?.status()).toBe(403);
    expect((await content.goto(`${WHATSAPP}/${slotBatch!.id}`))?.status()).toBe(403);
    const refused = await content.request.get(slotOpenHref!, { maxRedirects: 0 });
    expect(refused.status()).toBe(403);
    expect(refused.headers()["location"]).toBeUndefined();
    await content.goto("/admin");
    await expect(navLink(content)).toHaveCount(0);
  });

  test("switch off: pages, menu item, CV card, entry button and open route are gone", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const d = data!;
    const page = await pageAs(browser, baseURL, "admin", "/admin");
    const errors = watchServerErrors(page);
    await expect(navLink(page)).toHaveCount(1);
    await switchFeature("ops.whatsapp_batches", false);
    try {
      expect((await page.goto(WHATSAPP))?.status()).toBe(404);
      expect((await page.goto(`${WHATSAPP}/${slotBatch!.id}`))?.status()).toBe(404);
      expect((await page.request.get(slotOpenHref!, { maxRedirects: 0 })).status()).toBe(404);
      await page.goto("/admin");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(navLink(page)).toHaveCount(0);
      await page.goto(`/admin/cv-submissions/${d.cvSent.id}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("whatsapp-cv-card")).toHaveCount(0);
      await page.goto(`/admin/requirements/posters/${d.poster.id}/matches`);
      await expect(page.getByRole("heading", { level: 1, name: /Matching CVs/ })).toBeVisible();
      await expect(page.getByRole("link", { name: "WhatsApp many" })).toHaveCount(0);
    } finally {
      await switchFeature("ops.whatsapp_batches", true);
    }
    expect(errors()).toEqual([]);
  });
});
