import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { switchFeature } from "./d2-family-contacts-helpers";
import {
  cleanupDocRequestData,
  cvDocumentKinds,
  itemsOf,
  queuedNotifications,
  requestOf,
  resetCandidateRequests,
  seedDocRequestData,
  whatsappRevealLogs,
  type DocSeed,
  type RequestRow,
} from "./i1-doc-requests-helpers";
import { expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, missingCredentials, signIn, signInWith, type A11yOptions, type Credentials, type Role } from "./support";
import { waitForAnimations, waitForHydration } from "./talent-helpers";

/**
 * Document request links (ops.document_requests), desktop only (1440x900). Two website CVs are seeded per run
 * (i1-doc-requests-helpers.ts); the People Portal part asks the seeded adult candidate.
 * - Staff ask a CV for a passport copy, a photo and a titled "other" document in Telugu from the CV page. The card lists
 *   the 4 documents; Send on WhatsApp is a plain link to the logged route, which answers 303 to wa.me with the Telugu
 *   text and the private link, records the send and logs the reveal of the number. The To send tab is the send queue.
 * - A number on the WhatsApp opt-out list: the card says WhatsApp off, there is no send button and the route answers
 *   409 without revealing the number.
 * - The person opens the copied link in a fresh browser (no account) in Telugu: the 4 documents to send, the team's
 *   note, the no-fees line and no file names; a photo and a passport page are uploaded one at a time and turn
 *   "Received, being checked". Staff are alerted without the person's name, number or file names.
 * - Staff accept the photo (it joins the CV's documents), ask again for the passport page with a reason the person then
 *   sees, and mark the titled document as not needed (uploads for it are refused from then on).
 * - Stop link ends the link at once (page and uploads); New link reopens it with a working link while the old one,
 *   and one edited to claim the new version, stay dead.
 * - The People Portal candidate is asked from the candidate page (notified in-app and by email, without names), sees
 *   the home card, uploads on /talent/document-requests, and the home card turns to "checking".
 * - Refusals: a Content Manager gets 403 on the list, a request, the new-request page and the WhatsApp route; a People
 *   Portal account cannot upload to someone else's request or open the staff list; a forged link and a cross-site
 *   upload are refused; a minor cannot be asked and sees an explanation only.
 * - With the switch off the link page, the upload routes, the staff pages and route, the CV card, the nav item and the
 *   portal card and page are gone (the switch is always turned back on).
 * The tests run in order in one worker; afterAll removes everything the run made.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const FEATURE = "ops.document_requests";
const ADMIN_LIST = "/admin/document-requests";
const CANDIDATE_ID = process.env.E2E_CANDIDATE_ID ?? "";
const MINOR_ID = process.env.E2E_MINOR_CANDIDATE_ID ?? "";
const CONSENTED_MINOR: Credentials | null =
  process.env.E2E_TALENT_CONSENTED_MINOR_EMAIL && process.env.E2E_TALENT_CONSENTED_MINOR_PASSWORD
    ? { email: process.env.E2E_TALENT_CONSENTED_MINOR_EMAIL, password: process.env.E2E_TALENT_CONSENTED_MINOR_PASSWORD }
    : null;

const NOTE = "E2E test request. Not a real request.";
const OTHER_TITLE = "Trade test card";
const REASON = "The page is blurred. Please take the photo again in good light.";
const PHOTO_FILE = "e2e-docreq-photo.png";
const PASSPORT_FILE = "e2e-docreq-passport-first-page.jpg";
const LETTER_FILE = "e2e-docreq-experience-letter.pdf";

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | "te", ns: string): Catalogue => JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, `${ns}.json`), "utf8")) as Catalogue;
const DOCS = { en: catalogue("en", "worker-documents"), te: catalogue("te", "worker-documents") } as const;
const TRAVEL = { en: catalogue("en", "worker-travel"), te: catalogue("te", "worker-travel") } as const;
/** A catalogue text with its {placeholders} filled. */
const fmt = (text: string | undefined, values: Record<string, string | number> = {}): string => (text ?? "").replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));

/** Staff names of the CV request's documents (admin, English) and the person's names in Telugu. */
const STAFF_NAMES = { first: "Passport first page", last: "Passport last page", photo: "Photo on white background", other: `Other document: ${OTHER_TITLE}` } as const;
const TE_NAMES = {
  first: TRAVEL.te["cvDoc.passport_first_page.name"]!,
  last: TRAVEL.te["cvDoc.passport_last_page.name"]!,
  photo: TRAVEL.te["cvDoc.photo.name"]!,
  other: `${TRAVEL.te["cvDoc.other.name"]}: ${OTHER_TITLE}`,
} as const;

/**
 * Pages are scanned inside <main>: the shared top bars (the notification bell's "9+" badge for busy accounts) are not
 * this feature's markup. The person's page is scanned whole.
 */
const MAIN: A11yOptions = { include: ["main#main-content"] };

const TEST_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  "latin1",
);

let seed: DocSeed | null = null;
/** The CV request (made in the first test) and the profile request (made in the portal test). */
let cvRequest: RequestRow | null = null;
let candidateRequest: RequestRow | null = null;
/** Path of the person's current link (/documents/<token>) and of the link stopped by Stop link. */
let linkPath = "";
let stoppedLinkPath = "";

/** Axe on a settled page: toasts gone and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = MAIN): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

/** A page in its own browser context (separate cookies) at the desktop size: signed in, or anonymous on `target`. */
async function pageFor(browser: Browser, baseURL: string | undefined, who: Role | Credentials | null, target: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  if (who === null) await page.goto(target);
  else if (typeof who === "string") await signIn(page, who, { returnTo: target });
  else await signInWith(page, who, { returnTo: target });
  await dismissConsentBanner(page);
  return page;
}

const toast = (page: Page, text: string | RegExp): Locator => page.locator("[data-sonner-toast]").filter({ hasText: text });
/** The page of a locator (inner locators of filter({ has }) are relative, so they must start from the page). */
const pageOf = (scope: Page | Locator): Page => ("page" in scope ? scope.page() : scope);
/** One document of a request on the staff screens (the CV card or the request page), by its English name. */
const staffItem = (scope: Page | Locator, name: string): Locator => scope.getByTestId("drq-item").filter({ has: pageOf(scope).getByText(name, { exact: true }) });
/** One document on the person's page (link or People Portal), by its name in the page language. */
const personItem = (page: Page, name: string): Locator => page.getByTestId("document-request-item").filter({ has: page.getByText(name, { exact: true }) });

/** "Ask for documents" on a CV or candidate page: tick presets, title the "other" one, choose the language, add a note. */
async function askForDocuments(page: Page, card: Locator, opts: { presets: string[]; otherTitle?: string; language?: "English" | "Hindi" | "Telugu"; note?: string }): Promise<void> {
  const trigger = card.getByTestId("drq-ask");
  await waitForHydration(trigger);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Ask for documents" });
  await expect(dialog).toBeVisible();
  for (const key of opts.presets) await dialog.getByTestId(`drq-preset-${key}`).click();
  if (opts.otherTitle) await dialog.getByTestId("drq-title-other").fill(opts.otherTitle);
  if (opts.language) await dialog.getByRole("radio", { name: opts.language }).click();
  if (opts.note) await dialog.getByLabel("Note to the person (optional)").fill(opts.note);
  await expect(dialog.getByTestId("drq-submit")).toHaveText("Make the request");
  await dialog.getByTestId("drq-submit").click();
  await expect(toast(page, "made. Send the link on WhatsApp.")).toBeVisible({ timeout: 60_000 });
  await expect(dialog).toBeHidden();
}

/** "Copy the link" on the request page: the link is shown in the box under the button; returns its path. */
async function copyLink(page: Page): Promise<string> {
  const button = page.getByTestId("drq-copy-link");
  await waitForHydration(button);
  await button.click();
  const box = page.locator("#drq-copy-link-value");
  await expect(box).toHaveValue(/\/documents\/[^/?#]+$/);
  return new URL(await box.inputValue()).pathname;
}

/** A confirm-first button on the request page (Stop link, New link). */
async function confirmAction(page: Page, testId: string, confirmLabel: string, done: string): Promise<void> {
  const button = page.getByTestId(testId);
  await waitForHydration(button);
  await button.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: confirmLabel }).click();
  await expect(toast(page, done)).toBeVisible();
  await expect(dialog).toBeHidden();
}

/** A small real image (drawn on a canvas in the page), like a phone photo of a document. */
async function testImage(page: Page, type: "image/png" | "image/jpeg", text: string): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ type, text }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 220;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 320, 220);
      ctx.fillStyle = "#123456";
      ctx.font = "20px sans-serif";
      ctx.fillText(text, 20, 110);
      return canvas.toDataURL(type, 0.85);
    },
    { type, text },
  );
  return Buffer.from(dataUrl.split(",")[1]!, "base64");
}

/** Upload one file with the person's uploader (link page or People Portal page) for the document named `itemLabel`. */
async function uploadDocument(page: Page, lang: "en" | "te", itemLabel: string, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  const pick = page.getByLabel(DOCS[lang]["upload.pick"]!, { exact: true });
  await waitForHydration(pick);
  await pick.selectOption({ label: itemLabel });
  await page.getByLabel(TRAVEL[lang]["upload.file"]!, { exact: true }).setInputFiles(file);
  await page.getByRole("button", { name: TRAVEL[lang]["upload.submit"] }).click();
  await expect(personItem(page, itemLabel)).toHaveAttribute("data-status", "uploaded", { timeout: 60_000 });
}

/** The token of a link with a version the server never signed (someone guessing the next link would try this). */
function nextVersionForgery(link: string): string {
  const [body, signature] = decodeURIComponent(link.slice("/documents/".length)).split(".");
  const payload = JSON.parse(Buffer.from(body!, "base64url").toString("utf8")) as { v?: number };
  const forged = Buffer.from(JSON.stringify({ ...payload, v: (payload.v ?? 1) + 1 })).toString("base64url");
  return `/documents/${encodeURIComponent(`${forged}.${signature}`)}`;
}

const tokenOf = (link: string): string => decodeURIComponent(link.slice("/documents/".length));

/** POST one file to the person's upload route as a browser on this site would (same origin). */
function postLinkUpload(page: Page, baseURL: string | undefined, fields: { token: string; itemId: string }, lang: "en" | "te" = "te") {
  return page.request.post(`/documents/upload?lang=${lang}`, {
    headers: { origin: new URL(baseURL!).origin },
    multipart: { token: fields.token, kind: fields.itemId, file: { name: LETTER_FILE, mimeType: "application/pdf", buffer: TEST_PDF } },
  });
}

test.describe("document request links", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!CANDIDATE_ID || !hasCredentials("admin") || !hasCredentials("content") || !hasCredentials("candidate"), `E2E_CANDIDATE_ID / ${missingCredentials("admin")} / ${missingCredentials("content")} / ${missingCredentials("candidate")}`);
  test.use({ viewport: DESKTOP, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature(FEATURE, true);
    await resetCandidateRequests(CANDIDATE_ID);
    seed = await seedDocRequestData();
  });

  test.afterAll(async () => {
    await switchFeature(FEATURE, true);
    await cleanupDocRequestData(seed, CANDIDATE_ID);
  });

  test("staff ask a CV for documents in Telugu; Send on WhatsApp opens wa.me through the logged route", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const cv = seed!.cv;
    await signInAs(page, "admin", `/admin/cv-submissions/${cv.id}`);
    const card = page.locator("#document-requests");

    await test.step("the CV page has the Document requests card with nothing open, and the nav item", async () => {
      await expect(card.getByRole("heading", { name: "Document requests" })).toBeVisible();
      await expect(card.getByTestId("drq-person-card")).toHaveText("No open request.");
      await expect(page.getByRole("navigation").getByRole("link", { name: "Document requests", exact: true })).toHaveAttribute("href", ADMIN_LIST);
    });

    await test.step("Ask for documents: passport copy, photo and a titled other document, in Telugu, with a note", async () => {
      await askForDocuments(page, card, { presets: ["passport", "photo", "other"], otherTitle: OTHER_TITLE, language: "Telugu", note: NOTE });
      cvRequest = await requestOf({ cvId: cv.id });
      expect(cvRequest).toMatchObject({ status: "open", language: "te", link_version: 1, sent_count: 0, first_sent: false });
      expect((await itemsOf(cvRequest!.id)).map((i) => [i.kind, i.title, i.status])).toEqual([
        ["passport_first_page", null, "needed"],
        ["passport_last_page", null, "needed"],
        ["photo", null, "needed"],
        ["other", OTHER_TITLE, "needed"],
      ]);
      // A website CV has no account to notify; staff send the link.
      expect(await queuedNotifications(cvRequest!.id)).toEqual([]);
    });

    await test.step("the card lists the 4 documents and Send on WhatsApp links to the logged route", async () => {
      await expect(card.getByTestId("drq-open-link")).toHaveText(cvRequest!.code);
      await expect(card.getByTestId("drq-open-link")).toHaveAttribute("href", `${ADMIN_LIST}/${cvRequest!.id}`);
      await expect(card.getByTestId("drq-item")).toHaveCount(4);
      for (const name of Object.values(STAFF_NAMES)) {
        await expect(staffItem(card, name)).toHaveAttribute("data-status", "needed");
        await expect(staffItem(card, name)).toContainText("Waiting for the person");
      }
      await expect(card).toContainText("not sent yet");
      const whatsapp = card.getByTestId("drq-whatsapp");
      await expect(whatsapp).toHaveText("Send on WhatsApp");
      await expect(whatsapp).toHaveAttribute("href", `${ADMIN_LIST}/${cvRequest!.id}/whatsapp`);
      await expect(whatsapp).toHaveAttribute("target", "_blank");
      await expectAccessible(page, { include: ["#document-requests"] });
    });

    await test.step("the To send tab is the send queue: the request waits there with its WhatsApp button", async () => {
      await page.goto(`${ADMIN_LIST}?show=to_send&q=${cvRequest!.code}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Document requests");
      const row = page.getByTestId("drq-row");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(cv.name);
      await expect(row).toContainText(`CV ${cv.code} · Telugu`);
      await expect(row).toContainText("4 still to send");
      await expect(row.getByTestId("drq-row-whatsapp")).toHaveAttribute("href", `${ADMIN_LIST}/${cvRequest!.id}/whatsapp`);
      await expectAccessible(page);
    });

    await test.step("the route answers 303 to wa.me with the Telugu text and the link, records the send and logs the reveal", async () => {
      const response = await page.request.get(`${ADMIN_LIST}/${cvRequest!.id}/whatsapp`, { maxRedirects: 0 });
      expect(response.status()).toBe(303);
      expect(response.headers()["cache-control"]).toContain("no-store");
      // next.config's site-wide Referrer-Policy wins over the route's own; both keep the admin path away from wa.me.
      expect(["no-referrer", "strict-origin-when-cross-origin"]).toContain(response.headers()["referrer-policy"]);
      const location = response.headers()["location"] ?? "";
      expect(location.startsWith(`https://wa.me/${cv.phone.replace(/\D/g, "")}?text=`), "a wa.me link to the CV's number").toBe(true);
      const text = new URL(location).searchParams.get("text") ?? "";
      for (const part of [cv.firstName, cvRequest!.code, TE_NAMES.first, TE_NAMES.photo, TE_NAMES.other]) expect(text).toContain(part);
      expect(text).toMatch(/\/documents\/[\w.%-]+/);
      expect(await requestOf({ cvId: cv.id })).toMatchObject({ sent_count: 1, first_sent: true });
      expect(await whatsappRevealLogs(cv.id)).toBe(1);
    });

    await test.step("after the send the request leaves To send; the card offers a reminder next", async () => {
      await page.reload();
      await expect(page.getByTestId("drq-row")).toHaveCount(0);
      await page.goto(`/admin/cv-submissions/${cv.id}`);
      await expect(card).toContainText("last sent");
      await expect(card.getByTestId("drq-whatsapp")).toHaveText("Send a WhatsApp reminder");
    });
    expect(serverErrors()).toEqual([]);
  });

  test("a number that opted out of WhatsApp shows WhatsApp off and the route refuses it", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const cv = seed!.optedOut;
    await signInAs(page, "admin", `/admin/cv-submissions/${cv.id}`);
    const card = page.locator("#document-requests");

    await test.step("staff record the person's opt-out on the CV page; the card says WhatsApp off", async () => {
      const record = page.getByTestId("whatsapp-cv-opt-out");
      await waitForHydration(record);
      await record.click();
      const dialog = page.getByRole("dialog", { name: "Record an opt-out" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Record opt-out" }).click();
      // No toast check: the re-render that swaps in "Remove opt-out" unmounts the dialog's form before it can toast.
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("button", { name: "Remove opt-out" })).toBeVisible();
      await expect(card).toContainText("WhatsApp off");
      await expect(card).toContainText("This number asked not to get WhatsApp messages.");
    });

    let request: RequestRow | null = null;
    await test.step("the request is made, without a WhatsApp button", async () => {
      await askForDocuments(page, card, { presets: ["photo"] });
      request = await requestOf({ cvId: cv.id });
      expect(request).toMatchObject({ status: "open", language: "en", sent_count: 0 });
      await expect(card.getByTestId("drq-item")).toHaveCount(1);
      await expect(card.getByTestId("drq-whatsapp")).toHaveCount(0);
    });

    await test.step("the route answers 409 and reveals nothing; the request page offers the link to send another way", async () => {
      const response = await page.request.get(`${ADMIN_LIST}/${request!.id}/whatsapp`, { maxRedirects: 0 });
      expect(response.status()).toBe(409);
      expect(response.headers()["location"]).toBeUndefined();
      expect(await response.text()).toBe("This number asked not to get WhatsApp messages. Call them or ask in person.");
      expect(await whatsappRevealLogs(cv.id)).toBe(0);
      expect(await requestOf({ cvId: cv.id })).toMatchObject({ sent_count: 0, first_sent: false });

      await page.goto(`${ADMIN_LIST}/${request!.id}`);
      const link = page.getByTestId("drq-link-card");
      await expect(link).toContainText("WhatsApp off");
      await expect(link.getByTestId("drq-whatsapp")).toHaveCount(0);
      await expect(link.getByTestId("drq-copy-link")).toBeVisible();

      await page.goto(`${ADMIN_LIST}?show=to_send&q=${request!.code}`);
      const row = page.getByTestId("drq-row");
      await expect(row).toContainText("WhatsApp off");
      await expect(row.getByTestId("drq-row-whatsapp")).toHaveCount(0);
      await expect(row.getByTestId("drq-row-opted-out")).toHaveAttribute("href", `${ADMIN_LIST}/${request!.id}`);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("the person opens the private link in Telugu and uploads two documents without an account", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const cv = seed!.cv;
    await signInAs(page, "admin", `${ADMIN_LIST}/${cvRequest!.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Document request ${cvRequest!.code}`);
    linkPath = await copyLink(page);

    const person = await pageFor(browser, baseURL, null, `${linkPath}?lang=te`);
    const serverErrors = watchServerErrors(person);
    const view = person.getByTestId("document-request-page");

    await test.step("Telugu headings, the reference, the team's note, 4 documents to send and the no-fees line", async () => {
      await expect(view).toHaveAttribute("lang", "te");
      await expect(person.getByRole("heading", { level: 1 })).toHaveText(DOCS.te["page.title"]!);
      await expect(view).toContainText(fmt(DOCS.te["page.intro"], { name: cv.firstName, code: cvRequest!.code }));
      await expect(person.getByTestId("document-request-note")).toHaveText(NOTE);
      await expect(person.getByTestId("document-request-item")).toHaveCount(4);
      for (const name of Object.values(TE_NAMES)) {
        await expect(personItem(person, name)).toHaveAttribute("data-status", "needed");
        await expect(personItem(person, name)).toContainText(DOCS.te["item.status.needed"]!);
      }
      const trust = person.getByTestId("document-request-trust");
      await expect(trust).toContainText(DOCS.te["page.noFees"]!);
      await expect(trust.getByRole("link", { name: DOCS.te["page.safeLink"] })).toHaveAttribute("href", "/safe-recruitment");
      await expect(person.getByRole("navigation", { name: DOCS.te["page.languages"] }).getByRole("link", { name: "తెలుగు" })).toHaveAttribute("aria-current", "true");
    });

    await test.step("a private page: not indexed, no referrer, no sideways scroll, no serious axe violations", async () => {
      await expect(person.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      await expect(person.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
      await expectNoHorizontalScroll(person);
      await expectAccessible(person, {});
    });

    await test.step("the photo and the passport first page are uploaded one at a time and turn Received, being checked", async () => {
      await uploadDocument(person, "te", TE_NAMES.photo, { name: PHOTO_FILE, mimeType: "image/png", buffer: await testImage(person, "image/png", "E2E test photo") });
      await expect(personItem(person, TE_NAMES.photo)).toContainText(DOCS.te["item.status.uploaded"]!);
      await uploadDocument(person, "te", TE_NAMES.first, { name: PASSPORT_FILE, mimeType: "image/jpeg", buffer: await testImage(person, "image/jpeg", "E2E test passport page") });
      await expect(personItem(person, TE_NAMES.first)).toContainText(DOCS.te["item.status.uploaded"]!);
      await expect(personItem(person, TE_NAMES.last)).toHaveAttribute("data-status", "needed");
      expect((await itemsOf(cvRequest!.id)).map((i) => [i.kind, i.status, Boolean(i.file_id)])).toEqual([
        ["passport_first_page", "uploaded", true],
        ["passport_last_page", "needed", false],
        ["photo", "uploaded", true],
        ["other", "needed", false],
      ]);
    });

    await test.step("the page never shows file names, even after a reload", async () => {
      await person.reload();
      await expect(personItem(person, TE_NAMES.photo)).toHaveAttribute("data-status", "uploaded");
      const text = await person.locator("body").innerText();
      for (const name of [PHOTO_FILE, PASSPORT_FILE]) expect(text).not.toContain(name);
    });

    await test.step("staff are alerted once an hour, linked to the request, without the person's name, number or file names", async () => {
      const queued = await queuedNotifications(cvRequest!.id);
      const hours = new Set((await itemsOf(cvRequest!.id)).flatMap((i) => (i.upload_hour ? [i.upload_hour] : [])));
      expect(queued, "one alert per hour with uploads").toHaveLength(hours.size);
      for (const job of queued) {
        const payload = JSON.parse(job.payload) as { event: string; link: string; data: Record<string, unknown> };
        expect(payload).toMatchObject({ event: "document_request.uploaded", link: `${ADMIN_LIST}/${cvRequest!.id}`, data: { code: cvRequest!.code } });
        for (const secret of [cv.name, cv.phone.slice(3), PHOTO_FILE, PASSPORT_FILE]) expect(job.payload).not.toContain(secret);
      }
    });
    await person.context().close();
    expect(serverErrors()).toEqual([]);
  });

  test("staff accept, ask again and drop documents; the person sees the reason", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const cv = seed!.cv;
    await signInAs(page, "admin", `${ADMIN_LIST}/${cvRequest!.id}`);

    await test.step("the request page shows both uploads to review with a logged file link; the person's visit was recorded", async () => {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Document request ${cvRequest!.code}`);
      for (const name of [STAFF_NAMES.photo, STAFF_NAMES.first]) {
        await expect(staffItem(page, name)).toHaveAttribute("data-status", "uploaded");
        await expect(staffItem(page, name)).toContainText("To review");
        await expect(staffItem(page, name).getByTestId("drq-file")).toContainText("(opening is logged)");
      }
      await expect(page.getByText("2 still to send · 2 to review · 0 accepted · 0 not needed")).toBeVisible();
      expect(await requestOf({ cvId: cv.id })).toMatchObject({ opened: true });
      await expectAccessible(page);
    });

    await test.step("Accept the photo: it joins the CV's documents", async () => {
      const accept = staffItem(page, STAFF_NAMES.photo).getByTestId("drq-accept");
      await waitForHydration(accept);
      await accept.click();
      await expect(toast(page, "Accepted and added to the documents.")).toBeVisible();
      await expect(staffItem(page, STAFF_NAMES.photo)).toHaveAttribute("data-status", "accepted");
      expect(await cvDocumentKinds(cv.id)).toEqual(["photo"]);
    });

    await test.step("Ask again for the passport page: a reason is required, then the file goes back to the person", async () => {
      const passport = staffItem(page, STAFF_NAMES.first);
      await passport.getByTestId("drq-ask_again").click();
      const dialog = page.getByRole("dialog", { name: "Ask again" });
      await expect(dialog).toBeVisible();
      await dialog.getByTestId("drq-ask-again-submit").click();
      await expect(dialog.getByRole("alert")).toContainText("Reason: Tell the person what to fix. They will see this.");
      await expect(dialog.getByLabel("Reason the person sees")).toHaveAttribute("aria-invalid", "true");
      await dialog.getByLabel("Reason the person sees").fill(REASON);
      await dialog.getByTestId("drq-ask-again-submit").click();
      await expect(toast(page, "Returned. The person sees your reason on their page.")).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(passport).toHaveAttribute("data-status", "ask_again");
      await expect(passport).toContainText(`Reason given: ${REASON}`);
    });

    await test.step("Not needed for the titled document", async () => {
      const other = staffItem(page, STAFF_NAMES.other);
      const drop = other.getByTestId("drq-not_needed");
      await waitForHydration(drop);
      await drop.click();
      await expect(toast(page, "Marked as not needed.")).toBeVisible();
      await expect(other).toHaveAttribute("data-status", "not_needed");
      await expect(page.getByText("2 still to send · 0 to review · 1 accepted · 1 not needed")).toBeVisible();
      // Something was returned, so the next WhatsApp message asks again.
      await expect(page.getByTestId("drq-whatsapp")).toHaveText("Ask again on WhatsApp");
    });

    await test.step("an upload for the document no longer needed is refused, in the page language", async () => {
      const other = (await itemsOf(cvRequest!.id)).find((i) => i.kind === "other")!;
      const response = await postLinkUpload(page, baseURL, { token: tokenOf(linkPath), itemId: other.id });
      expect(response.status()).toBe(409);
      expect(await response.json()).toMatchObject({ ok: false, error: DOCS.te["errors.notNeeded"], code: "invalid_state" });
    });

    await test.step("the CV page lists the accepted photo as sent by the candidate", async () => {
      await page.goto(`/admin/cv-submissions/${cv.id}`);
      const documents = page.getByTestId("cv-documents");
      await expect(documents).toContainText(STAFF_NAMES.photo);
      await expect(documents).toContainText("sent by the candidate");
    });

    await test.step("the person's page shows Accepted, the reason to send again, and Not needed", async () => {
      const person = await pageFor(browser, baseURL, null, `${linkPath}?lang=te`);
      await expect(personItem(person, TE_NAMES.photo)).toHaveAttribute("data-status", "accepted");
      await expect(personItem(person, TE_NAMES.photo)).toContainText(DOCS.te["item.status.accepted"]!);
      await expect(personItem(person, TE_NAMES.first)).toHaveAttribute("data-status", "ask_again");
      await expect(personItem(person, TE_NAMES.first)).toContainText(DOCS.te["item.status.ask_again"]!);
      await expect(personItem(person, TE_NAMES.first).getByTestId("document-request-reason")).toHaveText(fmt(DOCS.te["item.reason"], { reason: REASON }));
      await expect(personItem(person, TE_NAMES.other)).toContainText(DOCS.te["item.status.not_needed"]!);
      // The uploader offers only what is still to send, the returned page first.
      const options = await person.getByLabel(DOCS.te["upload.pick"]!, { exact: true }).locator("option").allTextContents();
      expect(options).toEqual([TE_NAMES.first, TE_NAMES.last]);
      await person.context().close();
    });
    expect(serverErrors()).toEqual([]);
  });

  test("Stop link ends the person's link at once and New link gives a working one", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", `${ADMIN_LIST}/${cvRequest!.id}`);
    const linkCard = page.getByTestId("drq-link-card");

    await test.step("Stop link: the request closes as stopped", async () => {
      await confirmAction(page, "drq-stop-link", "Stop the link", "The link is stopped. It does not work any more.");
      await expect(linkCard).toContainText("Link stopped");
      await expect(page.getByTestId("drq-copy-link")).toHaveCount(0);
      await expect(page.getByTestId("drq-whatsapp")).toHaveCount(0);
      expect(await requestOf({ cvId: seed!.cv.id })).toMatchObject({ status: "stopped", link_version: 1 });
    });

    await test.step("the stopped link shows one message that leaks nothing, and its uploads are refused", async () => {
      const person = await pageFor(browser, baseURL, null, `${linkPath}?lang=te`);
      const invalid = person.getByTestId("document-request-invalid");
      await expect(invalid.getByRole("heading", { level: 1 })).toHaveText(DOCS.te["page.invalid.title"]!);
      await expect(invalid).toContainText(DOCS.te["page.noFees"]!);
      await expect(person.getByTestId("document-request-item")).toHaveCount(0);
      await expect(person.locator("body")).not.toContainText(cvRequest!.code);
      const last = (await itemsOf(cvRequest!.id)).find((i) => i.kind === "passport_last_page")!;
      const response = await postLinkUpload(person, baseURL, { token: tokenOf(linkPath), itemId: last.id });
      expect(response.status()).toBe(410);
      expect(await response.json()).toMatchObject({ ok: false, error: DOCS.te["errors.linkExpired"], code: "link_expired" });
      await person.context().close();
    });

    await test.step("New link reopens the request with a link that works; the stopped one stays dead", async () => {
      await confirmAction(page, "drq-new-link", "Make a new link", "New link made. Earlier links stopped working; send the new one.");
      await expect(page.getByTestId("drq-stop-link")).toBeVisible();
      expect(await requestOf({ cvId: seed!.cv.id })).toMatchObject({ status: "open", link_version: 2 });
      stoppedLinkPath = linkPath;
      linkPath = await copyLink(page);
      expect(linkPath).not.toBe(stoppedLinkPath);

      const person = await pageFor(browser, baseURL, null, linkPath);
      // No ?lang=: the page is in the language staff chose.
      await expect(person.getByTestId("document-request-page")).toHaveAttribute("lang", "te");
      await expect(person.getByTestId("document-request-item")).toHaveCount(4);
      await expect(personItem(person, TE_NAMES.first).getByTestId("document-request-reason")).toBeVisible();
      await person.goto(`${stoppedLinkPath}?lang=te`);
      await expect(person.getByTestId("document-request-invalid")).toBeVisible();
      await person.context().close();
    });
    expect(serverErrors()).toEqual([]);
  });

  test("a People Portal worker is asked from the candidate page, sees the home card and uploads on the portal", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", `/admin/candidates/${CANDIDATE_ID}`);
    const card = page.locator("#document-requests");
    const letter = TRAVEL.en["cvDoc.experience_letter.name"]!;

    await test.step("staff ask the profile for an experience letter; the account holder is notified without names", async () => {
      await expect(card.getByTestId("drq-person-card")).toHaveText("No open request.");
      await askForDocuments(page, card, { presets: ["experience_letter"], note: NOTE });
      candidateRequest = await requestOf({ candidateId: CANDIDATE_ID });
      expect(candidateRequest).toMatchObject({ status: "open", language: "en" });
      await expect(card.getByTestId("drq-item")).toHaveCount(1);
      await expect(staffItem(card, "Experience letter")).toHaveAttribute("data-status", "needed");
      // The profile has no mobile number, so there is nothing to open on WhatsApp.
      await expect(card.getByTestId("drq-whatsapp")).toHaveCount(0);
      const queued = await queuedNotifications(candidateRequest!.id);
      expect(queued).toHaveLength(1);
      const payload = JSON.parse(queued[0]!.payload) as { event: string; link: string; data: Record<string, unknown>; recipients: unknown[] };
      expect(payload).toMatchObject({ event: "document_request.created", link: "/talent/document-requests", data: { code: candidateRequest!.code, itemCount: 1 } });
      expect(payload.recipients).toHaveLength(1);
    });

    const worker = await pageFor(browser, baseURL, "candidate", "/talent");
    const workerErrors = watchServerErrors(worker);

    await test.step("the home card counts the document to send and opens the portal page", async () => {
      const home = worker.getByTestId("document-requests-home-card");
      await expect(home).toContainText(fmt(DOCS.en["home.count_one"], { count: 1 }));
      await home.getByRole("link", { name: DOCS.en["home.open"] }).click();
      await expect(worker).toHaveURL(/\/talent\/document-requests$/);
    });

    await test.step("the portal page lists the request with its document; the page is accessible", async () => {
      await expect(worker.getByRole("heading", { level: 1 })).toHaveText(DOCS.en["portal.title"]!);
      await expect(worker.getByRole("heading", { level: 2, name: fmt(DOCS.en["portal.reference"], { code: candidateRequest!.code }) })).toBeVisible();
      await expect(worker.getByTestId("document-request-note")).toHaveText(NOTE);
      await expect(personItem(worker, letter)).toHaveAttribute("data-status", "needed");
      await expect(personItem(worker, letter)).toContainText(DOCS.en["item.status.needed"]!);
      // No verified mobile number on this account: CV requests cannot be linked yet, and the page says how.
      await expect(worker.getByTestId("document-requests-verify-phone")).toHaveText(DOCS.en["portal.verifyPhone"]!);
      await expectNoHorizontalScroll(worker);
      await expectAccessible(worker);
    });

    await test.step("the worker uploads the letter; the page and the home card say it is being checked", async () => {
      await uploadDocument(worker, "en", letter, { name: LETTER_FILE, mimeType: "application/pdf", buffer: TEST_PDF });
      await expect(personItem(worker, letter)).toContainText(DOCS.en["item.status.uploaded"]!);
      await expect(worker.getByTestId("document-request-checking")).toContainText(DOCS.en["page.checking.title"]!);
      await worker.goto("/talent");
      await expect(worker.getByTestId("document-requests-home-card")).toContainText(DOCS.en["home.checking"]!);
    });

    await test.step("staff find it under To review", async () => {
      await page.goto(`${ADMIN_LIST}?show=review&q=${candidateRequest!.code}`);
      const row = page.getByTestId("drq-row");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("People Portal profile · English");
      await expect(row).toContainText("1 to review");
    });
    await worker.context().close();
    expect(serverErrors()).toEqual([]);
    expect(workerErrors()).toEqual([]);
  });

  test("people without access are refused", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const cvItems = await itemsOf(cvRequest!.id);
    const lastPage = cvItems.find((i) => i.kind === "passport_last_page")!;

    await test.step("a Content Manager (no candidate permissions) gets 403 on the list, a request, the new-request page and the WhatsApp route", async () => {
      const content = await pageFor(browser, baseURL, "content", "/admin");
      for (const target of [ADMIN_LIST, `${ADMIN_LIST}/${cvRequest!.id}`, `${ADMIN_LIST}/new?cv=${seed!.cv.id}`]) {
        expect((await content.goto(target))?.status(), target).toBe(403);
        await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
        await expect(content.getByText(cvRequest!.code)).toHaveCount(0);
      }
      await expect(content.getByRole("navigation").getByRole("link", { name: "Document requests", exact: true })).toHaveCount(0);
      const whatsapp = await content.request.get(`${ADMIN_LIST}/${cvRequest!.id}/whatsapp`, { maxRedirects: 0 });
      expect(whatsapp.status()).toBe(403);
      expect(whatsapp.headers()["location"]).toBeUndefined();
      await content.context().close();
    });

    await test.step("a People Portal account cannot upload to someone else's request or open the staff list", async () => {
      const worker = await pageFor(browser, baseURL, "candidate", "/talent");
      const response = await worker.request.post("/talent/document-requests/upload", {
        headers: { origin: new URL(baseURL!).origin },
        multipart: { requestId: cvRequest!.id, kind: lastPage.id, file: { name: LETTER_FILE, mimeType: "application/pdf", buffer: TEST_PDF } },
      });
      expect(response.status()).toBe(410);
      expect(await response.json()).toMatchObject({ ok: false, error: DOCS.en["errors.linkExpired"], code: "link_expired" });
      expect((await itemsOf(cvRequest!.id)).find((i) => i.id === lastPage.id)).toMatchObject({ status: "needed", file_id: null });

      expect([200, 403]).toContain((await worker.goto(ADMIN_LIST))?.status());
      await expect(worker.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(worker.getByText(cvRequest!.code)).toHaveCount(0);
      await worker.context().close();
    });

    await test.step("a link edited to claim the next version is refused, and so is an upload from another site", async () => {
      const forged = nextVersionForgery(linkPath);
      const person = await pageFor(browser, baseURL, null, forged);
      await expect(person.getByTestId("document-request-invalid")).toBeVisible();
      await expect(person.getByTestId("document-request-item")).toHaveCount(0);
      const refused = await postLinkUpload(person, baseURL, { token: tokenOf(forged), itemId: lastPage.id }, "en");
      expect(refused.status()).toBe(410);
      expect(await refused.json()).toMatchObject({ ok: false, error: DOCS.en["errors.linkExpired"], code: "link_expired" });
      const crossSite = await person.request.post("/documents/upload", {
        headers: { origin: "https://example.com" },
        multipart: { token: tokenOf(linkPath), kind: lastPage.id, file: { name: LETTER_FILE, mimeType: "application/pdf", buffer: TEST_PDF } },
      });
      expect(crossSite.status()).toBe(403);
      expect((await itemsOf(cvRequest!.id)).find((i) => i.id === lastPage.id)).toMatchObject({ status: "needed", file_id: null });
      await person.context().close();
    });

    await test.step("a minor cannot be asked, and sees an explanation only on the portal", async () => {
      if (!MINOR_ID) {
        test.info().annotations.push({ type: "skipped step", description: "Set E2E_MINOR_CANDIDATE_ID (npm run db:seed:e2e)" });
      } else {
        await signInAs(page, "admin", `${ADMIN_LIST}/new?candidate=${MINOR_ID}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask for documents");
        await expect(page.getByTestId("drq-new-blocked")).toHaveText("This person is under 18. Document requests are only for adults applying for jobs abroad.");
        await expect(page.getByTestId("drq-form")).toHaveCount(0);
      }
      if (!CONSENTED_MINOR) {
        test.info().annotations.push({ type: "skipped step", description: "Set E2E_TALENT_CONSENTED_MINOR_* (npm run db:seed:e2e)" });
        return;
      }
      const minor = await pageFor(browser, baseURL, CONSENTED_MINOR, "/talent/document-requests");
      await expect(minor.getByTestId("document-requests-minor")).toHaveText(DOCS.en["portal.minor"]!);
      await expect(minor.getByTestId("document-request-view")).toHaveCount(0);
      await expectAccessible(minor);
      await minor.context().close();
    });
  });

  test("with the switch off the link, the routes, the staff pages, the cards and the nav item are gone", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const cv = seed!.cv;
    await signInAs(page, "admin", `/admin/cv-submissions/${cv.id}`);
    const card = page.locator("#document-requests");
    const navLink = page.getByRole("navigation").getByRole("link", { name: "Document requests", exact: true });
    await expect(card).toBeVisible();
    await expect(navLink).toBeVisible();
    const worker = await pageFor(browser, baseURL, "candidate", "/talent");
    await expect(worker.getByTestId("document-requests-home-card")).toBeVisible();
    const person = await pageFor(browser, baseURL, null, linkPath);
    await expect(person.getByTestId("document-request-page")).toBeVisible();
    const lastPage = (await itemsOf(cvRequest!.id)).find((i) => i.kind === "passport_last_page")!;

    try {
      await switchFeature(FEATURE, false);

      await test.step("the person's link page and both upload routes answer 404", async () => {
        expect((await person.goto(linkPath))?.status()).toBe(404);
        await expect(person.getByTestId("document-request-page")).toHaveCount(0);
        expect((await postLinkUpload(person, baseURL, { token: tokenOf(linkPath), itemId: lastPage.id })).status()).toBe(404);
        const portalUpload = await worker.request.post("/talent/document-requests/upload", {
          headers: { origin: new URL(baseURL!).origin },
          multipart: { requestId: candidateRequest!.id, kind: lastPage.id, file: { name: LETTER_FILE, mimeType: "application/pdf", buffer: TEST_PDF } },
        });
        expect(portalUpload.status()).toBe(404);
      });

      await test.step("the staff list, request, new-request page and WhatsApp route answer 404", async () => {
        for (const target of [ADMIN_LIST, `${ADMIN_LIST}/${cvRequest!.id}`, `${ADMIN_LIST}/new?cv=${cv.id}`]) {
          expect((await page.goto(target))?.status(), target).toBe(404);
        }
        expect((await page.request.get(`${ADMIN_LIST}/${cvRequest!.id}/whatsapp`, { maxRedirects: 0 })).status()).toBe(404);
      });

      await test.step("the CV page has no Document requests card and the nav item is gone", async () => {
        await page.goto(`/admin/cv-submissions/${cv.id}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(card).toHaveCount(0);
        await expect(navLink).toHaveCount(0);
      });

      await test.step("the People Portal home card is gone and the portal page is not found", async () => {
        await worker.goto("/talent");
        await expect(worker.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(worker.getByTestId("document-requests-home-card")).toHaveCount(0);
        await worker.goto("/talent/document-requests");
        await expect(worker.getByTestId("talent-not-found")).toBeVisible();
      });
    } finally {
      await switchFeature(FEATURE, true);
    }

    await test.step("switched back on, the card, the nav item and the link work again", async () => {
      await page.reload();
      await expect(card).toBeVisible();
      await expect(navLink).toBeVisible();
      expect((await person.goto(linkPath))?.status()).toBe(200);
      await expect(person.getByTestId("document-request-page")).toBeVisible();
    });
    await worker.context().close();
    await person.context().close();
    expect(serverErrors()).toEqual([]);
  });
});
