import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { cleanupFamilyWorker, indianMobile, query, seedFamilyWorker, type FamilyWorker } from "./d2-family-contacts-helpers";
import { verifyPhoneFor } from "./e3-returning-workers-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials } from "./support";
import { confirmDateOfBirth, registerCandidate, waitForHydration } from "./talent-helpers";

/**
 * Refer a friend for workers (talent.refer_friend), desktop only:
 * - A People Portal worker without a verified phone is asked to verify it. With one, the menu item and the home card
 *   lead to Refer a friend; "Get my link" makes the link in one tap (Copy and Share on WhatsApp work).
 * - A friend opens the link (lands on the homepage with the referral UTM tags and the vsg_ref cookie), sees the
 *   referral notice on Send your CV and applies: the worker sees "1 friend applied", first name and stage only, and an
 *   in-app alert is queued for the worker's account (without the friend's name or number).
 * - A CV sent with the worker's own number does not count: staff see it under Referrals, Not counted, and on the CV
 *   page; the friend's CV page shows who referred them.
 * - A worker abroad gets a link from their private check-in link, in Telugu.
 * - Staff without candidates.manage are refused the referrals pages and download.
 * - Switched off: the menu item, the home card and the check-in card are gone and both refer pages are not found.
 * Test data: a fresh People Portal account (registered here), a Departed CV with a check-in link, the CVs the spec
 * sends and the referrers it makes; all removed at the end. The tests run in order in one worker.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const FLAG = "talent.refer_friend";
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | "te"): Catalogue => JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, "worker-refer.json"), "utf8")) as Catalogue;
const en = catalogue("en");
const te = catalogue("te");
const fill = (text: string, vars: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? `{${key}}`));

const tag = unique();
const FRIEND = { first: "Lakshmi", name: `Lakshmi Referfriend${tag}`, phone: indianMobile() };
const OWN_CV_NAME = `Ownnumber Referfriend${tag}`;
const WORKER_PHONE = indianMobile();

let worker: { context: BrowserContext; page: Page; email: string; name: string; userId: string } | null = null;
let checkinWorker: FamilyWorker | null = null;
let referralCode = "";
let shareUrl = "";
let originalFlag: { enabled: boolean } | null = null;

// ---------------------------------------------------------------------------------------------------------------
// Local database (test data and checks; the helper refuses any host but 127.0.0.1 / localhost)
// ---------------------------------------------------------------------------------------------------------------

async function cvByPhone(phone: string): Promise<{ id: string; code: string; referral_code: string | null } | null> {
  const [row] = await query<{ id: string; code: string; referral_code: string | null }>(
    "select id, code, referral_code from cv_submissions where phone = $1 order by created_at desc limit 1",
    [phone],
  );
  return row ?? null;
}

async function attribution(cvId: string): Promise<{ outcome: string; referrer_id: string; by_staff: boolean } | null> {
  const [row] = await query<{ outcome: string; referrer_id: string; by_staff: boolean }>("select outcome, referrer_id, by_staff from referral_attributions where cv_submission_id = $1", [cvId]);
  return row ?? null;
}

async function referrerByPhone(phone: string): Promise<{ id: string; code: string; source: string; status: string } | null> {
  const [row] = await query<{ id: string; code: string; source: string; status: string }>("select id, code, source, status from referrers where phone = $1", [phone]);
  return row ?? null;
}

/** Queued "a friend applied" alerts for one CV (the dev server runs no task worker, so they stay queued). */
async function friendAlerts(cvId: string): Promise<{ type: string; payload: string }[]> {
  return query<{ type: string; payload: string }>("select type, payload::text as payload from background_jobs where dedupe_key = $1", [`notify:referral.friend_applied:${cvId}`]);
}

async function cleanup(): Promise<void> {
  const cvs = (await query<{ id: string; code: string }>("select id, code from cv_submissions where phone = any($1::text[])", [[FRIEND.phone, WORKER_PHONE]])).filter(Boolean);
  if (cvs.length) {
    const ids = cvs.map((c) => c.id);
    await query("delete from background_jobs where dedupe_key = any($1::text[])", [ids.map((id) => `notify:referral.friend_applied:${id}`)]);
    await query("delete from background_jobs where payload->>'event' = 'cv.received' and payload->'data'->>'code' = any($1::text[])", [cvs.map((c) => c.code)]);
    // Referral attributions cascade with the CV.
    await query("delete from cv_submissions where id = any($1::uuid[])", [ids]).catch((error: unknown) => {
      console.warn(`CVs sent by the spec were kept: ${error instanceof Error ? error.message : String(error)}`);
    });
  }
  const phones = [WORKER_PHONE, ...(checkinWorker ? [checkinWorker.phone] : [])];
  await query("delete from referrers where phone = any($1::text[])", [phones]).catch((error: unknown) => {
    console.warn(`Referrers made by the spec were kept: ${error instanceof Error ? error.message : String(error)}`);
  });
  await cleanupFamilyWorker(checkinWorker);
  if (worker) await query("update users set phone = null, phone_verified_at = null where lower(email) = lower($1)", [worker.email]);
}

// ---------------------------------------------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------------------------------------------

/** A page in its own browser context (separate cookies) at the desktop size. */
async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  return context.newPage();
}

/** Uncaught errors in the browser (React errors, failed hydration) while a test runs. */
function watchPageErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return () => errors;
}

const navLink = (page: Page): Locator => page.getByRole("navigation").getByRole("link", { name: "Refer a friend", exact: true });
const linkBox = (page: Page): Locator => page.getByTestId("worker-referral-link-box");

/** Send your CV as a visitor: name, number, the first trade and consent. */
async function sendCv(page: Page, person: { name: string; phone: string }): Promise<void> {
  const form = page.getByTestId("send-cv-form");
  await waitForHydration(form);
  await form.getByLabel("Full name").fill(person.name);
  await form.getByLabel("Mobile / WhatsApp number").fill(person.phone);
  await form.getByTestId("trade-select").selectOption({ index: 1 });
  await form.getByRole("checkbox", { name: /I agree that Venkat Sai Global may call/ }).check();
  await page.getByTestId("send-cv-submit").click();
  await expect(page.getByTestId("cv-confirmation")).toBeVisible({ timeout: 60_000 });
}

/** Switch "Refer a friend for workers" on or off as the Super Admin in Settings, Modules. */
async function setSwitch(admin: Page, on: boolean): Promise<void> {
  const toggle = admin.getByTestId(`toggle-${FLAG}`);
  await admin.goto("/admin/settings/modules");
  await expect(toggle).toHaveAttribute("aria-label", /^Refer a friend for workers/);
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
    await waitForHydration(toggle);
    await toggle.click();
    await expect(admin.getByText(new RegExp(`^Refer a friend for workers .* switched ${on ? "on" : "off"}$`))).toBeVisible();
  }
  await admin.reload();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

test.describe("refer a friend for workers", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: DESKTOP });
  // In order, in one worker: later tests use the link and CVs of earlier ones, and the switch test turns the feature off.
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ browser }, testInfo) => {
    test.setTimeout(240_000);
    for (const role of ["ops", "content", "admin"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    const [flag] = await query<{ enabled: boolean }>("select enabled from feature_flags where key = $1", [FLAG]);
    originalFlag = flag ?? null;
    checkinWorker = await seedFamilyWorker();

    const context = await browser.newContext({ baseURL, viewport: DESKTOP });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(baseURL).origin });
    const page = await context.newPage();
    const account = await registerCandidate(page, testInfo, "refer");
    await confirmDateOfBirth(page, 30);
    const [user] = await query<{ id: string }>("select id from users where lower(email) = lower($1)", [account.email]);
    worker = { context, page, email: account.email, name: account.name, userId: user!.id };
  });

  test.afterAll(async () => {
    test.setTimeout(120_000);
    // Back to what it was, in case the switch test stopped half-way.
    if (originalFlag) await query("update feature_flags set enabled = $2 where key = $1", [FLAG, originalFlag.enabled]);
    else await query("delete from feature_flags where key = $1", [FLAG]);
    await worker?.context.close();
    await cleanup();
  });

  test("a People Portal worker gets a link in one tap and sees the friend who applied", async ({ browser }) => {
    test.setTimeout(480_000);
    const page = worker!.page;
    const pageErrors = watchPageErrors(page);
    const serverErrors = watchServerErrors(page);

    await test.step("without a verified phone the page asks the worker to verify it", async () => {
      await page.goto("/talent/refer");
      await expect(page.getByRole("heading", { level: 1, name: en["page.title"] })).toBeVisible();
      await expect(page.getByTestId("worker-referral-verify-phone")).toHaveText(en["page.verifyPhone"]!);
      await expect(page.getByRole("link", { name: en["page.verifyPhoneLink"] })).toHaveAttribute("href", "/account#contact");
      await expect(page.getByTestId("worker-referral-get-link")).toHaveCount(0);
    });

    await verifyPhoneFor(worker!.email, WORKER_PHONE);

    await test.step("the menu item and the home card lead to Refer a friend", async () => {
      await page.goto("/talent");
      const card = page.getByTestId("refer-friend-home-card");
      await expect(card).toContainText(en["home.text"]!);
      await expect(card.getByRole("link", { name: en["home.open"] })).toHaveAttribute("href", "/talent/refer");
      await expect(navLink(page)).toHaveAttribute("href", "/talent/refer");
      await navLink(page).click();
      await page.waitForURL((url) => url.pathname === "/talent/refer");
      await expect(page.getByRole("heading", { level: 2, name: en["getLink.title"] })).toBeVisible();
      await expect(page.getByTestId("worker-referral-free")).toContainText(en["page.free"]!);
      await expect(page.getByTestId("worker-referral-free").getByRole("link", { name: en["page.safeLink"] })).toHaveAttribute("href", "/safe-recruitment");
      // Nothing is made on a page load.
      expect(await referrerByPhone(WORKER_PHONE)).toBeNull();
      await expectNoA11yViolations(page);
    });

    await test.step("'Get my link' makes the link; Copy and Share on WhatsApp work", async () => {
      const form = page.getByTestId("worker-referral-get-link");
      await waitForHydration(form);
      await form.getByRole("button", { name: en["getLink.button"] }).click();
      const box = linkBox(page);
      await expect(box).toContainText(en["link.ready"]!);
      await expect(box).toBeFocused();
      referralCode = (await box.getByTestId("referral-code").textContent())!.trim();
      expect(referralCode).toMatch(/^[A-Z0-9]{6}$/);
      shareUrl = await box.getByTestId("worker-referral-link").inputValue();
      expect(shareUrl).toMatch(new RegExp(`/r/${referralCode}$`));
      const whatsapp = await box.getByTestId("worker-referral-whatsapp").getAttribute("href");
      expect(whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/);
      expect(whatsapp).toContain(encodeURIComponent(shareUrl));

      await box.getByTestId("worker-referral-copy").click();
      await expect(box.getByTestId("worker-referral-copy")).toHaveText(en["link.copied"]!);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shareUrl);

      expect(await referrerByPhone(WORKER_PHONE)).toMatchObject({ code: referralCode, source: "people_portal", status: "active" });
    });

    await test.step("on reload the link stays the same, and the home card offers 'See my friends'", async () => {
      await page.reload();
      await expect(linkBox(page).getByTestId("worker-referral-link")).toHaveValue(shareUrl);
      await expect(page.getByTestId("worker-referral-empty")).toHaveText(en["list.empty"]!);
      await expectNoA11yViolations(page);
      await page.goto("/talent");
      await expect(page.getByTestId("refer-friend-home-card").getByRole("link", { name: en["home.see"] })).toHaveAttribute("href", "/talent/refer");
    });

    await test.step("a friend opens the link, sees the referral notice and applies", async () => {
      const friend = await newPage(browser);
      const friendErrors = watchServerErrors(friend);
      await friend.goto(`/r/${referralCode}`);
      await friend.waitForURL((url) => url.pathname === "/");
      const landed = new URL(friend.url());
      expect(landed.searchParams.get("utm_source")).toBe("refer_a_friend");
      expect(landed.searchParams.get("utm_medium")).toBe("whatsapp");
      expect(landed.toString()).not.toContain(referralCode);
      const cookies = await friend.context().cookies();
      expect(cookies.find((c) => c.name === "vsg_ref")).toMatchObject({ value: referralCode, httpOnly: true, sameSite: "Lax" });
      await dismissConsentBanner(friend);

      await friend.goto("/send-cv");
      await expect(friend.getByTestId("referral-notice")).toContainText("A friend referred you.");
      await sendCv(friend, FRIEND);
      expect(friendErrors()).toEqual([]);
      await friend.context().close();

      const cv = await cvByPhone(FRIEND.phone);
      expect(cv?.referral_code).toBe(referralCode);
      expect(await attribution(cv!.id)).toMatchObject({ outcome: "counted", by_staff: false });
    });

    await test.step("the worker sees 1 friend (first name and stage only) and an alert is queued for them", async () => {
      await page.goto("/talent/refer");
      await expect(page.getByTestId("worker-referral-count")).toHaveText(fill(en["list.count_one"]!, { count: 1 }));
      const friendRow = page.getByTestId("worker-referral-friend");
      await expect(friendRow).toHaveCount(1);
      await expect(friendRow).toContainText(FRIEND.first);
      await expect(friendRow).toContainText(en["stage.received"]!);
      await expect(friendRow).not.toContainText(`Referfriend${tag}`);
      await expect(page.getByTestId("worker-referral-friends")).not.toContainText(FRIEND.phone.slice(3));
      await expect(page.getByTestId("worker-referral-friends")).not.toContainText(`Referfriend${tag}`);
      await expect(page.getByText(/reward/i)).toHaveCount(0);

      const cv = await cvByPhone(FRIEND.phone);
      const alerts = await friendAlerts(cv!.id);
      expect(alerts, "one in-app alert task").toHaveLength(1);
      expect(alerts[0]!.type).toBe("notifications.dispatch");
      expect(JSON.parse(alerts[0]!.payload)).toMatchObject({ event: "referral.friend_applied", recipients: [{ userId: worker!.userId }], link: "/talent/refer" });
      expect(alerts[0]!.payload).not.toContain(FRIEND.first);
      expect(alerts[0]!.payload).not.toContain(FRIEND.phone.slice(3));

      await page.goto("/talent");
      await expect(page.getByTestId("refer-friend-home-card")).toContainText(fill(en["list.count_one"]!, { count: 1 }));
    });

    expect(pageErrors(), "page errors").toEqual([]);
    expect(serverErrors(), "server errors").toEqual([]);
  });

  test("a CV with the worker's own number does not count, and staff see why", async ({ browser, page: ops }) => {
    test.setTimeout(420_000);
    test.skip(!referralCode, "needs the link from the first test");
    const serverErrors = watchServerErrors(ops);

    await test.step("the worker's own number is sent through the link", async () => {
      const visitor = await newPage(browser);
      await visitor.goto(`/send-cv?ref=${referralCode}`);
      await dismissConsentBanner(visitor);
      await expect(visitor.getByTestId("referral-notice")).toBeVisible();
      await sendCv(visitor, { name: OWN_CV_NAME, phone: WORKER_PHONE });
      await visitor.context().close();
      const cv = await cvByPhone(WORKER_PHONE);
      expect(cv?.referral_code, "only counted CVs keep the code").toBeNull();
      expect(await attribution(cv!.id)).toMatchObject({ outcome: "self_referral" });
      expect(await friendAlerts(cv!.id)).toHaveLength(0);
    });

    await test.step("the worker still sees one friend", async () => {
      const page = worker!.page;
      await page.goto("/talent/refer");
      await expect(page.getByTestId("worker-referral-count")).toHaveText(fill(en["list.count_one"]!, { count: 1 }));
      await expect(page.getByTestId("worker-referral-friend")).toHaveCount(1);
    });

    await test.step("staff see the CV under Not counted, with the reason", async () => {
      await signInAs(ops, "ops", "/admin/referrals?view=not_counted");
      await expect(ops.getByRole("heading", { level: 1, name: "Referrals" })).toBeVisible();
      const row = ops.getByRole("row").filter({ has: ops.getByTestId("not-counted-row").filter({ hasText: OWN_CV_NAME }) });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Own number (self-referral)");
      await expect(row).toContainText(referralCode);
      await expect(row).not.toContainText(WORKER_PHONE.slice(3));

      await ops.goto("/admin/referrals?view=not_counted&outcome=monthly_limit");
      await expect(ops.getByTestId("not-counted-row").filter({ hasText: OWN_CV_NAME })).toHaveCount(0);
    });

    await test.step("the CV page shows who referred it and that it did not count", async () => {
      await ops.goto("/admin/referrals?view=not_counted&outcome=self_referral");
      await ops.getByTestId("not-counted-row").filter({ hasText: OWN_CV_NAME }).getByRole("link", { name: OWN_CV_NAME }).click();
      await ops.waitForURL(/\/admin\/cv-submissions\/[0-9a-f-]{36}$/);
      const card = ops.getByTestId("cv-referral-card");
      await expect(card).toContainText(`Referred by ${worker!.name} (${referralCode}, People Portal)`);
      await expect(card.getByTestId("cv-referral-outcome")).toHaveText("Not counted: Own number (self-referral)");
      await expect(card.getByTestId("cv-referral-next-step")).toBeVisible();
      // The same number is the referrer: the card also shows the friends this worker referred.
      await expect(card.getByTestId("cv-referral-own")).toContainText(`This worker referred 1 friend with code ${referralCode}`);
    });

    await test.step("the friend's CV page shows the referrer and that it counted", async () => {
      const friendCv = await cvByPhone(FRIEND.phone);
      await ops.goto(`/admin/cv-submissions/${friendCv!.id}`);
      const card = ops.getByTestId("cv-referral-card");
      await expect(card).toContainText(`Referred by ${worker!.name} (${referralCode}, People Portal)`);
      await expect(card.getByTestId("cv-referral-outcome")).toHaveText("Counted");
      await expect(card.getByTestId("cv-referral-next-step")).toHaveCount(0);
    });

    expect(serverErrors(), "server errors").toEqual([]);
  });

  test("a worker abroad gets a link from the private check-in link, in Telugu", async ({ page }) => {
    test.setTimeout(300_000);
    const cw = checkinWorker!;
    const pageErrors = watchPageErrors(page);
    const serverErrors = watchServerErrors(page);

    await test.step("the check-in page shows the refer card", async () => {
      await page.goto(`/checkin/${cw.checkinCode}?lang=en`);
      await dismissConsentBanner(page);
      const card = page.getByTestId("refer-friend-checkin-card");
      await expect(card.getByRole("heading", { level: 2 })).toHaveText(en["checkin.title"]!);
      await expect(card.getByRole("link", { name: en["checkin.button"] })).toHaveAttribute("href", `/checkin/${cw.checkinCode}/refer?lang=en`);
    });

    await test.step("the refer page in Telugu makes the link in one tap", async () => {
      await page.goto(`/checkin/${cw.checkinCode}/refer?lang=te`);
      const refer = page.getByTestId("checkin-refer-page");
      await expect(refer).toHaveAttribute("lang", "te");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(fill(te.hello!, { name: cw.firstName }));
      await expectNoA11yViolations(page);
      expect(await referrerByPhone(cw.phone)).toBeNull();

      const form = page.getByTestId("worker-referral-get-link");
      await waitForHydration(form);
      await form.getByRole("button", { name: te["checkin.button"] }).click();
      const box = linkBox(page);
      await expect(box).toContainText(te["link.ready"]!);
      const code = (await box.getByTestId("referral-code").textContent())!.trim();
      await expect(box.getByTestId("worker-referral-link")).toHaveValue(new RegExp(`/r/${code}$`));
      await expect(box.getByTestId("worker-referral-whatsapp")).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
      expect(await referrerByPhone(cw.phone)).toMatchObject({ code, source: "checkin_link", status: "active" });
      await expectNoA11yViolations(page);

      await page.reload();
      await expect(linkBox(page).getByTestId("referral-code")).toHaveText(code);
      await expect(page.getByTestId("worker-referral-empty")).toHaveText(te["list.empty"]!);
    });

    await test.step("an unknown check-in code is not found", async () => {
      const response = await page.goto("/checkin/ZZZZZZZZZZZZ/refer?lang=en");
      expect(response?.status()).toBe(404);
      await expect(page.getByTestId("worker-referral-panel")).toHaveCount(0);
    });

    expect(pageErrors(), "page errors").toEqual([]);
    expect(serverErrors(), "server errors").toEqual([]);
  });

  test("staff without candidates.manage cannot open referrals or download them", async ({ page: content }) => {
    test.setTimeout(180_000);
    await signInAs(content, "content", "/admin");
    await expect(content.getByRole("heading", { level: 1 })).toBeVisible();
    const response = await content.goto("/admin/referrals?view=not_counted");
    expect(response?.status()).toBeLessThan(500);
    await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
    await expect(content.getByTestId("not-counted-row")).toHaveCount(0);
    await expect(content.getByText(OWN_CV_NAME)).toHaveCount(0);

    const download = await content.request.get("/admin/referrals/export?view=referrers", { maxRedirects: 0 });
    expect(download.status()).toBe(403);
  });

  test("switched off: the menu item and cards are gone and the refer pages are not found", async ({ page: admin }) => {
    test.setTimeout(420_000);
    const cw = checkinWorker!;
    const page = worker!.page;
    await signInAs(admin, "admin", "/admin/settings/modules");
    try {
      await setSwitch(admin, false);

      await page.goto("/talent");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(navLink(page)).toHaveCount(0);
      await expect(page.getByTestId("refer-friend-home-card")).toHaveCount(0);

      // The portal page has a loading screen, so the response has started (200) by the time it is refused: check what renders.
      const portal = await page.goto("/talent/refer");
      expect(portal?.status()).toBeLessThan(500);
      await expect(page.getByTestId("talent-not-found")).toBeVisible();
      await expect(page.getByTestId("worker-referral-panel")).toHaveCount(0);

      const visitor = await newPage(admin.context().browser()!);
      await visitor.goto(`/checkin/${cw.checkinCode}?lang=en`);
      await expect(visitor.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(visitor.getByTestId("refer-friend-checkin-card")).toHaveCount(0);
      const checkin = await visitor.goto(`/checkin/${cw.checkinCode}/refer?lang=en`);
      expect(checkin?.status()).toBe(404);
      await expect(visitor.getByTestId("worker-referral-panel")).toHaveCount(0);
      await visitor.context().close();
    } finally {
      await setSwitch(admin, true);
    }

    await page.goto("/talent");
    await expect(navLink(page)).toBeVisible();
    await expect(page.getByTestId("refer-friend-home-card")).toBeVisible();
  });
});
