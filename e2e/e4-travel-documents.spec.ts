import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { query, switchFeature } from "./d2-family-contacts-helpers";
import { expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, missingCredentials, signInWith, type A11yOptions, type Credentials, type Role } from "./support";
import { expectTranslated, waitForAnimations, waitForHydration } from "./talent-helpers";

/**
 * Travel documents checklist for workers (ops.travel_documents), desktop only. Uses the "E2E Travel Worker" seeded by
 * seedTravelDocumentsQa (npm run db:seed:e2e): an adult with a verified phone, a passport that expires in about four
 * months, an accepted offer whose mobilisation has the 8 default items (the employment visa sent by staff) and a
 * website CV at "Visa" with a photo.
 * - The worker opens the checklist from the home card: 8 translated items, who does each, the visa file they may open,
 *   official links in a new tab and the short passport warning.
 * - The worker sends the passport through the checklist dialog (the row turns "Being checked" without a reload; staff
 *   are alerted in-app without the worker's name, phone or file name) and adds the passport first page to the CV
 *   visa file with the in-page uploader.
 * - The page and the application page in Telugu and Hindi (portal language switcher), without raw keys.
 * - Staff open the mobilisation from the alert link and verify the passport (the worker sees "Accepted"); the CV page
 *   shows the travel file card.
 * - Refusals: a Content Manager is refused the CV and mobilisation pages, another worker sees nothing of this journey,
 *   a minor sees an explanation only. With the switch off the page, home card, application link and CV card are gone
 *   (the switch is always turned back on).
 * The tests run in order in one worker. beforeAll puts the worker's items and the CV documents back to the seeded
 * state, so the spec can run again without a new seed.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const FEATURE = "ops.travel_documents";
const JOB_TITLE = "E2E Travel documents job (test job)";
const ITEM_KEYS = [
  "passport_validity",
  "medical_fitness",
  "employment_visa",
  "emigration_clearance",
  "pre_departure_orientation",
  "employment_contract",
  "travel_ticket",
  "insurance",
] as const;

const TRAVEL: Credentials | null =
  process.env.E2E_TRAVEL_WORKER_EMAIL && process.env.E2E_TRAVEL_WORKER_PASSWORD ? { email: process.env.E2E_TRAVEL_WORKER_EMAIL, password: process.env.E2E_TRAVEL_WORKER_PASSWORD } : null;
const MINOR: Credentials | null =
  process.env.E2E_TALENT_CONSENTED_MINOR_EMAIL && process.env.E2E_TALENT_CONSENTED_MINOR_PASSWORD
    ? { email: process.env.E2E_TALENT_CONSENTED_MINOR_EMAIL, password: process.env.E2E_TALENT_CONSENTED_MINOR_PASSWORD }
    : null;
const MOBILISATION_ID = process.env.E2E_TRAVEL_MOBILISATION_ID ?? "";
const APPLICATION_ID = process.env.E2E_TRAVEL_APPLICATION_ID ?? "";
const CV_ID = process.env.E2E_TRAVEL_CV_ID ?? "";

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | "hi" | "te", ns: string): Catalogue => JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, `${ns}.json`), "utf8")) as Catalogue;
const EN = catalogue("en", "worker-travel");
const JOBS = catalogue("en", "talent-jobs");
const LOCALES = { te: catalogue("te", "worker-travel"), hi: catalogue("hi", "worker-travel") } as const;
/** A catalogue text with its {placeholders} filled. */
const fill = (text: string | undefined, values: Record<string, string | number> = {}): string => (text ?? "").replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));

/**
 * Portal pages are scanned inside <main>: the shared top bar's notification bell (badge "9+" for busy accounts) fails
 * axe's label-content-name-mismatch, which is not this feature's markup.
 */
const PORTAL_MAIN: A11yOptions = { include: ["main#main-content"] };

/** Codes and state read from the local database in beforeAll. */
let mobilisationCode = "";
let cvCode = "";
let passportItemId = "";
let savedLocale: string | null = null;

/** Axe on a settled page: toasts gone and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = PORTAL_MAIN): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageFor(browser: Browser, baseURL: string | undefined, who: Role | Credentials, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  if (typeof who === "string") await signInAs(page, who, returnTo);
  else {
    await signInWith(page, who, { returnTo });
    await dismissConsentBanner(page);
  }
  return page;
}

const journey = (page: Page): Locator => page.getByTestId(`travel-mobilisation-${mobilisationCode}`);
const itemRow = (page: Page, key: (typeof ITEM_KEYS)[number]): Locator => journey(page).getByTestId(`travel-item-${key}`);
const cvCard = (page: Page): Locator => page.getByTestId(`travel-cv-${cvCode}`);

/** A small real JPEG (drawn on a canvas in the page), like a phone photo of a passport page. */
async function testJpeg(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 220;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 320, 220);
    ctx.fillStyle = "#123456";
    ctx.font = "20px sans-serif";
    ctx.fillText("E2E test passport page", 20, 110);
    return canvas.toDataURL("image/jpeg", 0.8);
  });
  return Buffer.from(dataUrl.split(",")[1]!, "base64");
}

const TEST_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  "latin1",
);
const PASSPORT_FILE = "e2e-passport-test.pdf";

/** Pick a language with the portal's language switcher and wait until the page is in it. */
async function switchLanguage(page: Page, name: RegExp, lang: "en" | "hi" | "te"): Promise<void> {
  const button = page.getByRole("button", { name: "Change language" }).first();
  await waitForHydration(button);
  await button.click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
}

test.describe("travel documents checklist for workers", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!TRAVEL || !MOBILISATION_ID || !APPLICATION_ID || !CV_ID, "Set E2E_TRAVEL_* (npm run db:seed:e2e)");
  test.skip(!hasCredentials("admin") || !hasCredentials("content") || !hasCredentials("candidate"), `${missingCredentials("admin")} / ${missingCredentials("content")} / ${missingCredentials("candidate")}`);
  test.use({ viewport: DESKTOP, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature(FEATURE, true);
    const [mobilisation] = await query<{ code: string }>("select code from mobilisation_records where id = $1", [MOBILISATION_ID]);
    const [cv] = await query<{ code: string }>("select code from cv_submissions where id = $1", [CV_ID]);
    const [passport] = await query<{ id: string }>("select id from mobilisation_checklist_items where mobilisation_id = $1 and key = 'passport_validity'", [MOBILISATION_ID]);
    const [worker] = await query<{ locale: string | null }>("select locale from users where lower(email) = lower($1)", [TRAVEL!.email]);
    if (!mobilisation || !cv || !passport || !worker) throw new Error("The travel documents test data is missing: run npm run db:seed:e2e");
    mobilisationCode = mobilisation.code;
    cvCode = cv.code;
    passportItemId = passport.id;
    savedLocale = worker.locale;
    // Back to the seeded state (what seedTravelDocumentsQa does): the worker's items to send, the CV with its photo only.
    await query(
      "update mobilisation_checklist_items set status = 'pending', file_id = null, completed_at = null, verified_by_user_id = null, verified_at = null, rejection_reason = null where mobilisation_id = $1 and responsible_party = 'candidate' and status <> 'pending'",
      [MOBILISATION_ID],
    );
    await query("delete from cv_submission_documents where submission_id = $1 and kind <> 'photo'", [CV_ID]);
    await query("update cv_submissions set status = 'visa' where id = $1", [CV_ID]);
  });

  test.afterAll(async () => {
    await switchFeature(FEATURE, true);
    if (TRAVEL) await query("update users set locale = $2 where lower(email) = lower($1)", [TRAVEL.email, savedLocale]);
  });

  test("the worker opens the checklist from the home card and sees every item", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInWith(page, TRAVEL!, { returnTo: "/talent" });
    await dismissConsentBanner(page);

    await test.step("the home card shows what needs the worker and opens the checklist", async () => {
      const card = page.getByTestId("travel-home-card");
      await expect(card).toBeVisible();
      // The 3 items to send on the checklist plus the CV's 3 missing visa-file kinds; the photo is the 1 done of 8 + 4.
      await expect(card.getByTestId("travel-home-your-turn")).toHaveText(fill(EN["home.yourTurn_other"], { count: 6 }));
      await expect(card).toContainText(fill(EN["home.progress"], { done: 1, total: 12 }));
      await card.getByRole("link", { name: EN["home.open"] }).click();
      await expect(page).toHaveURL(/\/talent\/travel$/);
    });

    await test.step("the page is healthy: one h1, no sideways scroll, no serious axe violations", async () => {
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN["page.title"]!);
      await expect(journey(page)).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectAccessible(page);
    });

    await test.step("the journey shows the job, progress and all 8 items with who does each", async () => {
      const card = journey(page);
      await expect(card.getByRole("heading", { level: 2 })).toContainText(JOB_TITLE);
      await expect(card.getByTestId("travel-progress")).toHaveText(fill(EN["job.progress"], { done: 0, total: 8 }));
      await expect(card).toContainText(fill(EN["job.yourTurn_other"], { count: 3 }));
      await expect(card.locator('[data-testid^="travel-item-"]:not([data-testid="travel-item-status"])')).toHaveCount(8);
      for (const key of ITEM_KEYS) await expect(itemRow(page, key)).toContainText(EN[`item.${key}.name`]!);

      const passport = itemRow(page, "passport_validity");
      await expect(passport).toContainText(fill(EN["job.whoActs"], { party: EN["party.candidate"]! }));
      await expect(passport.getByTestId("travel-item-status")).toHaveText(JOBS["enum.checklistStatus.pending"]!);
      await expect(passport.getByRole("button", { name: fill(JOBS["documents.submitNamed"], { name: EN["item.passport_validity.name"]! }) })).toBeVisible();

      const visa = itemRow(page, "employment_visa");
      await expect(visa).toContainText(fill(EN["job.whoActs"], { party: EN["party.venkat_sai"]! }));
      await expect(visa.getByTestId("travel-item-status")).toHaveText(JOBS["enum.checklistStatus.submitted"]!);
      await expect(visa.getByRole("link", { name: /e2e-employment-visa-test\.pdf/ })).toHaveAttribute("target", "_blank");
      await expect(visa.getByRole("button")).toHaveCount(0);

      const emigrate = itemRow(page, "emigration_clearance").locator('a[href="https://emigrate.gov.in"]');
      await expect(emigrate).toHaveAttribute("target", "_blank");
      await expect(emigrate).toHaveAttribute("rel", /noopener/);
      await expect(emigrate).toContainText(EN["link.newTab"]!);
    });

    await test.step("the short passport validity warning and the travel facts show", async () => {
      const check = journey(page).getByTestId("travel-passport-check");
      await expect(check).toContainText(EN["passport.short"]!.split("{date}")[0]!.trim());
      await expect(check).toContainText("six months");
      await expect(journey(page)).toContainText(EN["fact.travelDate"]!);
      await expect(journey(page)).not.toContainText(EN["fact.notBooked"]!);
      await expect(journey(page).getByRole("link", { name: EN["job.openApplication"] })).toHaveAttribute("href", `/talent/applications/${APPLICATION_ID}`);
    });

    await test.step("the side column lists help numbers and the official sources with the date they were checked", async () => {
      await expect(page.getByRole("heading", { name: EN["profile.title"] })).toBeVisible();
      // The manage link sits in the card body: as a header button it squeezed the title to one word a line.
      await expect(page.getByTestId("travel-profile-documents").getByRole("link", { name: EN["profile.manage"] })).toHaveAttribute("href", "/talent/profile#documents");
      await expect(page.getByRole("heading", { name: EN["info.title"] })).toBeVisible();
      await expect(page.getByText(EN["source.checked"]!.split("{date}")[0]!.trim())).toBeVisible();
    });
    expect(serverErrors()).toEqual([]);
  });

  test("the worker sends the passport and adds a passport page to the CV visa file", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInWith(page, TRAVEL!, { returnTo: "/talent/travel" });
    await dismissConsentBanner(page);
    const since = new Date(Date.now() - 5_000);

    await test.step("Send → upload a PDF → Send for checking; the row turns Being checked without a reload", async () => {
      const passport = itemRow(page, "passport_validity");
      const send = passport.getByRole("button", { name: fill(JOBS["documents.submitNamed"], { name: EN["item.passport_validity.name"]! }) });
      await waitForHydration(send);
      await send.click();
      const dialog = page.getByRole("alertdialog", { name: fill(JOBS["documents.submitTitle"], { name: EN["item.passport_validity.name"]! }) });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel(`${JOBS["documents.file"]}: Choose file`).setInputFiles({ name: PASSPORT_FILE, mimeType: "application/pdf", buffer: TEST_PDF });
      await expect(dialog.getByRole("button", { name: `Remove ${PASSPORT_FILE}` })).toBeVisible({ timeout: 30_000 });
      await dialog.getByRole("button", { name: JOBS["documents.send"] }).click();
      await expect(page.locator("[data-sonner-toast]").filter({ hasText: JOBS["documents.sent"]! })).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(passport.getByTestId("travel-item-status")).toHaveText(JOBS["enum.checklistStatus.submitted"]!);
      await expect(passport.getByRole("button", { name: /send/i })).toHaveCount(0);
      await expect(journey(page)).toContainText(fill(EN["job.yourTurn_other"], { count: 2 }));
    });

    await test.step("staff are alerted in-app, linked to the mobilisation, without the worker's name, phone or file name", async () => {
      const tasks = await query<{ type: string; payload: string }>(
        "select type, payload::text as payload from background_jobs where payload->>'event' = 'mobilisation.document_submitted' and dedupe_key like $1 and created_at >= $2",
        [`notify-staff:mobilisation-item-submitted:${passportItemId}:%`, since],
      );
      expect(tasks, "one in-app alert task for the passport").toHaveLength(1);
      expect(tasks[0]!.type).toBe("notifications.dispatch_staff");
      const payload = JSON.parse(tasks[0]!.payload) as { permission: string; link: string; data: Record<string, unknown> };
      expect(payload).toMatchObject({
        permission: "recruitment.mobilisation",
        link: `/admin/mobilisation/${MOBILISATION_ID}`,
        data: { mobilisationCode, item: "Passport valid for travel", jobTitle: JOB_TITLE, by: "worker" },
      });
      const [worker] = await query<{ phone: string; display_name: string }>("select phone, display_name from users where lower(email) = lower($1)", [TRAVEL!.email]);
      for (const secret of [worker!.display_name, worker!.phone.slice(3), TRAVEL!.email, PASSPORT_FILE]) expect(tasks[0]!.payload).not.toContain(secret);
    });

    await test.step("the CV visa file shows 1 of 4; the passport first page is added with the in-page uploader", async () => {
      const card = cvCard(page);
      await expect(card.getByTestId("travel-cv-progress")).toHaveText(fill(EN["cv.fileProgress"], { done: 1, total: 4 }));
      await expect(card.getByTestId("travel-cv-kind-photo")).toContainText(EN["cv.received"]!.split("{date}")[0]!.trim());
      await expect(card.getByTestId("travel-cv-kind-passport_first_page")).toContainText(EN["cv.needed"]!);

      const kind = card.getByLabel(EN["upload.kind"]!);
      await waitForHydration(kind);
      await kind.selectOption({ label: EN["cvDoc.passport_first_page.name"]! });
      await card.getByLabel(EN["upload.file"]!, { exact: true }).setInputFiles({ name: "e2e-passport-first-page.jpg", mimeType: "image/jpeg", buffer: await testJpeg(page) });
      await card.getByRole("button", { name: EN["upload.submit"] }).click();
      await expect(card.getByText(fill(EN["upload.uploaded"], { kind: EN["cvDoc.passport_first_page.name"]!, file: "e2e-passport-first-page.jpg" }))).toBeVisible();
      // refreshOnUpload: the server render comes back without a manual reload.
      await expect(card.getByTestId("travel-cv-progress")).toHaveText(fill(EN["cv.fileProgress"], { done: 2, total: 4 }));
      await expect(card.getByTestId("travel-cv-kind-passport_first_page")).toContainText(EN["cv.received"]!.split("{date}")[0]!.trim());
      await expect(card.getByTestId("travel-cv-kind-passport_last_page")).toContainText(EN["cv.needed"]!);
      await expectAccessible(page);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("the checklist and the application page read in Telugu and Hindi", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInWith(page, TRAVEL!, { returnTo: "/talent/travel" });
    await dismissConsentBanner(page);
    await expect(journey(page)).toBeVisible();

    for (const [lang, name] of [
      ["te", /తెలుగు/],
      ["hi", /हिन्दी|हिंदी/],
    ] as const) {
      await test.step(`${lang}: the switcher translates the page, item names and statuses without raw keys`, async () => {
        const t = LOCALES[lang];
        await switchLanguage(page, name, lang);
        await expectTranslated(page, "/talent/travel", lang);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(t["page.title"]!);
        await expect(itemRow(page, "passport_validity")).toContainText(t["item.passport_validity.name"]!);
        await expect(itemRow(page, "emigration_clearance")).toContainText(t["item.emigration_clearance.name"]!);
        await expect(cvCard(page).getByTestId("travel-cv-progress")).toHaveText(fill(t["cv.fileProgress"], { done: 2, total: 4 }));
      });
    }

    await test.step("hi: the application page shows the translated status and links to the full checklist", async () => {
      const t = LOCALES.hi;
      const [m] = await query<{ status: string }>("select status from mobilisation_records where id = $1", [MOBILISATION_ID]);
      await expectTranslated(page, `/talent/applications/${APPLICATION_ID}`, "hi");
      await expect(page.getByText(t[`status.${m!.status}`]!, { exact: true })).toBeVisible();
      await expect(page.getByText(t["item.passport_validity.name"]!)).toBeVisible();
      const link = page.getByTestId("application-travel-link");
      await expect(link).toHaveText(t["link.fromApplication"]!);
      await link.click();
      await expect(page).toHaveURL(/\/talent\/travel$/);
      await expect(journey(page)).toBeVisible();
    });

    await test.step("back to English", async () => {
      await switchLanguage(page, /English/, "en");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN["page.title"]!);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("staff verify the passport from the alert link and see the CV travel file", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", `/admin/mobilisation/${MOBILISATION_ID}`);

    await test.step("the mobilisation record shows the passport as Submitted; Verify accepts it", async () => {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("E2E Travel Worker");
      await expect(page.getByRole("main")).toContainText(mobilisationCode);
      const row = page.locator("li").filter({ hasText: /^Passport valid for travel/ });
      await expect(row).toContainText("Submitted");
      const verify = row.getByRole("button", { name: "Verify" });
      await waitForHydration(verify);
      await verify.click();
      await expect(row).toContainText("Verified");
      await expect(row.getByRole("button", { name: "Verify" })).toHaveCount(0);
    });

    await test.step("the worker sees Accepted and one more item done", async () => {
      const worker = await pageFor(browser, baseURL, TRAVEL!, "/talent/travel");
      await expect(itemRow(worker, "passport_validity").getByTestId("travel-item-status")).toHaveText(JOBS["enum.checklistStatus.verified"]!);
      await expect(journey(worker).getByTestId("travel-progress")).toHaveText(fill(EN["job.progress"], { done: 1, total: 8 }));
      await worker.context().close();
    });

    await test.step("the CV page shows the travel file card: 2 of 4 received, the last page still needed", async () => {
      await page.goto(`/admin/cv-submissions/${CV_ID}`);
      const card = page.getByTestId("cv-travel-file");
      await expect(card).toBeVisible();
      await expect(card).toContainText("Travel file");
      await expect(card).toContainText("2 of 4 received");
      await expect(card.getByRole("listitem").filter({ hasText: "Passport last page" })).toHaveText("Passport last page: Needed");
      await expect(card.getByRole("listitem").filter({ hasText: "Passport first page" })).toHaveText("Passport first page: Received");
      await expectAccessible(page, PORTAL_MAIN);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("people without access are refused or see nothing of this journey", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);

    await test.step("a Content Manager (no candidates.view) is refused the CV and mobilisation pages", async () => {
      const content = await pageFor(browser, baseURL, "content", "/admin");
      // The CV page refuses before anything streams (403); /admin/mobilisation has a loading boundary that streams first,
      // so its refusal arrives as the access page in a 200 response.
      for (const [target, status] of [
        [`/admin/cv-submissions/${CV_ID}`, [403]],
        [`/admin/mobilisation/${MOBILISATION_ID}`, [200, 403]],
      ] as const) {
        expect(status, target).toContain((await content.goto(target))?.status());
        await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
        await expect(content.getByTestId("cv-travel-file")).toHaveCount(0);
        await expect(content.getByText(mobilisationCode)).toHaveCount(0);
      }
      await content.context().close();
    });

    await test.step("another worker sees none of this worker's journey or CV", async () => {
      const other = await pageFor(browser, baseURL, "candidate", "/talent/travel");
      await expect(other.getByRole("heading", { level: 1 })).toHaveText(EN["page.title"]!);
      await expect(other.getByTestId(`travel-mobilisation-${mobilisationCode}`)).toHaveCount(0);
      await expect(other.getByTestId(`travel-cv-${cvCode}`)).toHaveCount(0);
      await expect(other.getByText(JOB_TITLE)).toHaveCount(0);
      await other.context().close();
    });

    await test.step("the worker is refused the staff mobilisation page", async () => {
      const worker = await pageFor(browser, baseURL, TRAVEL!, "/talent");
      expect([200, 403]).toContain((await worker.goto(`/admin/mobilisation/${MOBILISATION_ID}`))?.status());
      await expect(worker.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(worker.getByText(mobilisationCode)).toHaveCount(0);
      await worker.context().close();
    });

    await test.step("a minor sees an explanation only, and no home card", async () => {
      if (!MINOR) {
        test.info().annotations.push({ type: "skipped step", description: "Set E2E_TALENT_CONSENTED_MINOR_* (npm run db:seed:e2e)" });
        return;
      }
      const minor = await pageFor(browser, baseURL, MINOR, "/talent/travel");
      await expect(minor.getByTestId("travel-minor")).toHaveText(EN["page.minor"]!);
      await expect(minor.locator('[data-testid^="travel-mobilisation-"], [data-testid^="travel-cv-"]')).toHaveCount(0);
      await expectAccessible(minor);
      await minor.goto("/talent");
      await expect(minor.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(minor.getByTestId("travel-home-card")).toHaveCount(0);
      await minor.context().close();
    });
  });

  test("with the switch off the page, home card, application link and CV card are gone", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInWith(page, TRAVEL!, { returnTo: "/talent" });
    await dismissConsentBanner(page);
    await expect(page.getByTestId("travel-home-card")).toBeVisible();
    const staff = await pageFor(browser, baseURL, "admin", `/admin/cv-submissions/${CV_ID}`);
    await expect(staff.getByTestId("cv-travel-file")).toBeVisible();
    try {
      await switchFeature(FEATURE, false);

      // The People Portal's loading boundary streams first, so "not found" is the portal's not-found view.
      await page.goto("/talent/travel");
      await expect(page.getByTestId("talent-not-found")).toBeVisible();
      await expect(journey(page)).toHaveCount(0);

      await page.goto("/talent");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("travel-home-card")).toHaveCount(0);

      await page.goto(`/talent/applications/${APPLICATION_ID}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText(JOBS["documents.title"]!)).toBeVisible();
      await expect(page.getByTestId("application-travel-link")).toHaveCount(0);

      await staff.reload();
      await expect(staff.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(staff.getByTestId("cv-travel-file")).toHaveCount(0);
    } finally {
      await switchFeature(FEATURE, true);
      await staff.context().close();
    }
    expect(serverErrors()).toEqual([]);
  });
});
