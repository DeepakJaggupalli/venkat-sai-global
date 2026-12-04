import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { expect as baseExpect, test, type APIResponse, type FrameLocator, type Page } from "@playwright/test";

import { chooseOption, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials } from "./support";

/**
 * Job widget (site.job_widget): /embed/openings is a small script-free page with the newest requirement posters that
 * ITIs, polytechnics and partner websites show in an iframe. Only that path may be framed by other sites (CSP
 * frame-ancestors *, no X-Frame-Options); every other page keeps frame-ancestors 'self' and X-Frame-Options
 * SAMEORIGIN. Each link opens on our site in a new tab with utm_source=job_widget&utm_medium=embed (and the partner as
 * utm_campaign). Staff build the code in Command Centre, Content, Job widget: the snippet and the live preview follow
 * the options.
 *
 * The "partner website" is a tiny page served by this spec on another origin (127.0.0.1, a free port). The local
 * database decides how many posters are live, so counts are checked against the widget's own answer, never fixed.
 *
 * The last test switches the widget off through the local database with E:VenkatSaiGlobal-work	mplocal-flag.mjs
 * (override with E2E_LOCAL_FLAG_SCRIPT; it refuses any database that is not on 127.0.0.1 / localhost) and always turns
 * it back on.
 */

// The dev server compiles routes on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const WIDGET = "/embed/openings";
const HEADING = "Latest overseas openings - Venkat Sai Global";
const SNIPPET_TITLE = "Latest openings from Venkat Sai Global";
const UTM = "utm_source=job_widget&utm_medium=embed";
const PARTNER_REF = "govt-iti-vizag";
const ITEM = 'li class="item"';
const FLAG = "site.job_widget";
const FLAG_SCRIPT = process.env.E2E_LOCAL_FLAG_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-flag.mjs";

/** "off" stores the switch as off in the local database; "reset" deletes that row, so the default (on) applies again. */
function setFlag(mode: "off" | "reset"): void {
  execFileSync(process.execPath, [FLAG_SCRIPT, mode, FLAG], { stdio: "pipe", timeout: 30_000 });
}

/**
 * The paste-in code from the brief, for a widget address, written as the Command Centre writes it: "&" in the address
 * is "&amp;" (valid HTML that browsers decode), so the partner page below also proves that form loads.
 */
function snippet(src: string): string {
  return `<iframe src="${src.replaceAll("&", "&amp;")}" width="100%" height="460" style="border:0" loading="lazy" title="${SNIPPET_TITLE}"></iframe>`;
}

/** The value of one CSP directive ("frame-ancestors" -> "*"), or undefined. */
function cspDirective(response: APIResponse, name: string): string | undefined {
  const csp = response.headers()["content-security-policy"] ?? "";
  const directive = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `));
  return directive?.slice(name.length + 1).trim();
}

/** Openings in a widget page's HTML (one list item each). */
function itemCount(html: string): number {
  return html.split(ITEM).length - 1;
}

/** Every link inside a widget (page or frame) opens our site in a new tab with the widget's UTM tags. */
async function expectTrackedLinks(widget: Page | FrameLocator, campaign?: string): Promise<void> {
  const links = widget.locator("main.widget a");
  const count = await links.count();
  expect(count, "the widget has at least one link").toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const link = links.nth(i);
    await expect(link).toHaveAttribute("href", new RegExp(`^/[^?]*\\?${UTM}${campaign ? `&utm_campaign=${campaign}` : ""}$`));
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");
  }
}

test.describe("Job widget", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: { width: 1440, height: 900 } });
  // The last test switches the widget off for the whole site, so the tests run one after another.
  test.describe.configure({ mode: "default" });

  test("the widget lists at most `limit` openings with tracked links and only its path may be framed by other sites", async ({ page, request }) => {
    test.setTimeout(240_000);
    const res = await request.get(`${WIDGET}?limit=3`, { timeout: 180_000 });
    expect(res.status()).toBe(200);
    const headers = res.headers();
    expect(headers["content-type"]).toContain("text/html");
    expect(headers["x-frame-options"], "the widget sends no X-Frame-Options").toBeUndefined();
    expect(cspDirective(res, "frame-ancestors"), "any site may frame the widget").toBe("*");
    expect(headers["x-robots-tag"]).toBe("noindex");
    // Cached briefly by shared caches, the same for everyone: no cookie is set and nothing varies on cookies.
    expect(headers["cache-control"]).toMatch(/^public, .*s-maxage=\d+/);
    expect(headers["set-cookie"]).toBeUndefined();
    expect(headers.vary ?? "").not.toMatch(/cookie/i);

    // limit=3 shows the newest three or fewer, never more than the widget has.
    const html = await res.text();
    const all = itemCount(await (await request.get(`${WIDGET}?limit=10`)).text());
    expect(itemCount(html)).toBe(Math.min(3, all));
    expect(html).not.toContain("<script");

    // Every other page keeps today's framing protection.
    for (const path of ["/", "/requirements", `${WIDGET}/more`]) {
      const other = await request.get(path, { timeout: 180_000 });
      expect(other.headers()["x-frame-options"], path).toBe("SAMEORIGIN");
      expect(cspDirective(other, "frame-ancestors"), path).toBe("'self'");
    }

    // In the browser: heading, at most three openings, every link tracked and opening in a new tab.
    await page.goto(`${WIDGET}?limit=3`);
    await expect(page.getByRole("heading", { level: 1, name: HEADING })).toBeVisible();
    await expect(page.locator("main.widget")).not.toHaveClass(/\bdark\b/);
    const items = page.getByRole("list", { name: "Openings" }).getByRole("listitem");
    if (all > 0) {
      await expect(items).toHaveCount(Math.min(3, all));
      await expect(page.getByText("We never charge candidates to apply.")).toBeVisible();
      await expect(page.getByRole("link", { name: /^See all openings/ })).toHaveAttribute("href", `/requirements?${UTM}`);
    } else {
      await expect(page.getByText("No openings are listed right now.")).toBeVisible();
    }
    await expectTrackedLinks(page);
  });

  test.describe("on a partner website", () => {
    let server: Server;
    let partnerOrigin: string;

    test.beforeAll(async ({ baseURL }) => {
      const site = baseURL ?? "http://localhost:3000";
      const pages: Record<string, string> = {
        "/partner": snippet(`${site}${WIDGET}?limit=3&theme=dark&ref=${PARTNER_REF}`),
        "/framing-home": `<iframe src="${site}/" width="100%" height="460" title="Home page"></iframe>`,
      };
      server = createServer((req, res) => {
        const body = pages[req.url ?? ""];
        res.writeHead(body ? 200 : 404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<!doctype html><html lang="en"><head><title>Partner ITI</title></head><body><h1>Partner ITI</h1>${body ?? ""}</body></html>`);
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      partnerOrigin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      expect(partnerOrigin).not.toBe(new URL(site).origin);
    });

    test.afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    test("the pasted code shows the widget, and its links open our site in a new tab with the partner as campaign", async ({ page, context, request, baseURL }) => {
      test.setTimeout(240_000);
      const all = itemCount(await (await request.get(`${WIDGET}?limit=10`, { timeout: 180_000 })).text());

      await page.goto(`${partnerOrigin}/partner`);
      await expect(page.getByRole("heading", { level: 1, name: "Partner ITI" })).toBeVisible();
      const frame = page.frameLocator(`iframe[title="${SNIPPET_TITLE}"]`);
      await expect(frame.getByRole("heading", { level: 1, name: HEADING })).toBeVisible();
      await expect(frame.locator("main.widget")).toHaveClass(/\bdark\b/);
      await expectTrackedLinks(frame, PARTNER_REF);
      if (all === 0) {
        await expect(frame.getByText("No openings are listed right now.")).toBeVisible();
        return;
      }
      const items = frame.getByRole("list", { name: "Openings" }).getByRole("listitem");
      await expect(items).toHaveCount(Math.min(3, all));
      await expect(frame.getByRole("link", { name: /^See all openings/ })).toBeVisible();

      // The first opening opens its public page on our site in a new tab, tagged for Analytics.
      const first = items.first().getByRole("link");
      const href = await first.getAttribute("href");
      expect(href).toMatch(/^\/requirements\/[^/?]+\?/);
      const [popup] = await Promise.all([context.waitForEvent("page"), first.click()]);
      await popup.waitForURL(/\/requirements\//, { waitUntil: "commit", timeout: 180_000 });
      expect(popup.url()).toBe(new URL(href ?? "", baseURL).toString());
      expect(popup.url()).toContain(`${UTM}&utm_campaign=${PARTNER_REF}`);
      await popup.close();
      expect(page.url(), "the partner page stays where it was").toBe(`${partnerOrigin}/partner`);
    });

    test("other pages of our site still refuse to be framed by another site", async ({ page }) => {
      test.setTimeout(240_000);
      const blocked: string[] = [];
      page.on("console", (message) => {
        if (/frame-ancestors|X-Frame-Options/i.test(message.text())) blocked.push(message.text());
      });
      await page.goto(`${partnerOrigin}/framing-home`, { timeout: 180_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Partner ITI" })).toBeVisible();
      await expect.poll(() => blocked.length, { timeout: 120_000 }).toBeGreaterThan(0);
      // Nothing of the home page renders inside the frame.
      await expect(page.frameLocator('iframe[title="Home page"]').locator("#main-content")).toHaveCount(0);
    });
  });

  test.describe("Command Centre builder", () => {
    test.skip(!hasCredentials("content"), missingCredentials("content"));

    test("signed-out visitors are sent to sign in", async ({ request }) => {
      test.setTimeout(240_000);
      const res = await request.get("/admin/content/job-widget", { maxRedirects: 0, timeout: 180_000 });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      expect(res.headers().location).toContain("/sign-in");
    });

    test("staff change the options, the code and the live preview follow, and the code copies", async ({ page, context, request, baseURL }) => {
      test.setTimeout(300_000);
      const serverErrors = watchServerErrors(page);
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(baseURL ?? "http://localhost:3000").origin });
      await signInAs(page, "content", "/admin/content/job-widget");

      await expect(page.getByRole("heading", { level: 1, name: "Job widget" })).toBeVisible();
      await expect(page.locator('a[href="/admin/content/job-widget"]').first()).toBeAttached();

      const code = page.getByTestId("job-widget-code");
      const preview = page.getByTestId("job-widget-preview");
      const frame = page.frameLocator('[data-testid="job-widget-preview"]');
      /** The snippet points at the public site address; the path and query are what the options change. */
      const expectCode = async (query: string) => {
        await expect(code).toHaveText(new RegExp(`^${escapeRegExp(snippet(`__SITE__${WIDGET}${query}`)).replace("__SITE__", "https?://[^/\"]+")}$`));
      };
      /** The preview is the real widget for the same options (without the partner) and shows what the widget serves. */
      const expectPreview = async (query: string) => {
        await expect(preview).toHaveAttribute("src", `${WIDGET}${query}`);
        await expect(page.getByRole("link", { name: "Open in a new tab" })).toHaveAttribute("href", `${WIDGET}${query}`);
        await expect(frame.getByRole("heading", { level: 1, name: HEADING })).toBeVisible();
        const expected = itemCount(await (await request.get(`${WIDGET}${query}`)).text());
        await expect(frame.locator("li.item")).toHaveCount(expected);
        if (expected === 0) await expect(frame.locator("main.widget.notice")).toBeVisible();
      };

      // Defaults: five openings, light, every trade and country, no partner.
      await expectCode("");
      await expectPreview("");
      await expect(frame.locator("main.widget")).not.toHaveClass(/\bdark\b/);

      await chooseOption(page, "Number of openings", /^3$/);
      await expectCode("?limit=3");
      await expectPreview("?limit=3");

      await chooseOption(page, "Country", "United Arab Emirates");
      await expectCode("?limit=3&country=AE");
      await expectPreview("?limit=3&country=AE");

      await page.getByRole("radio", { name: "Dark (black box)" }).check();
      await expectCode("?limit=3&country=AE&theme=dark");
      await expectPreview("?limit=3&country=AE&theme=dark");
      await expect(frame.locator("main.widget")).toHaveClass(/\bdark\b/);

      // The partner reference is cleaned up for reports; the preview leaves it out so staff clicks never count.
      await page.getByLabel("Partner name for reports").fill("Govt ITI, Vizag");
      await expect(page.getByText(`Used as "${PARTNER_REF}"`)).toBeVisible();
      await expectCode(`?limit=3&country=AE&theme=dark&ref=${PARTNER_REF}`);
      await expectPreview("?limit=3&country=AE&theme=dark");

      await chooseOption(page, "Trade", "Welder");
      await expectCode(`?limit=3&trade=welder&country=AE&theme=dark&ref=${PARTNER_REF}`);
      await expectPreview("?limit=3&trade=welder&country=AE&theme=dark");

      // The copy button puts exactly the code shown on the clipboard and says so.
      const shown = (await code.textContent()) ?? "";
      await page.getByRole("button", { name: "Copy code" }).click();
      await expect(page.getByRole("status").filter({ hasText: "code copied to clipboard" })).toBeAttached();
      await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);

      await expectNoA11yViolations(page);
      expect(serverErrors()).toEqual([]);
    });
  });

  test("switched off: partner sites get a neutral box with a link to our website (still HTTP 200); switched on: openings again", async ({ page, request }) => {
    test.skip(!existsSync(FLAG_SCRIPT), `Needs ${FLAG_SCRIPT} (set E2E_LOCAL_FLAG_SCRIPT)`);
    test.setTimeout(240_000);
    setFlag("off");
    try {
      const res = await page.goto(`${WIDGET}?limit=3&ref=${PARTNER_REF}`, { timeout: 180_000 });
      expect(res?.status()).toBe(200);
      await expect(page.locator("main.widget.notice")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: HEADING })).toBeVisible();
      await expect(page.getByRole("list", { name: "Openings" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /^Visit Venkat Sai Global/ })).toHaveAttribute("href", `/?${UTM}&utm_campaign=${PARTNER_REF}`);
      await expectTrackedLinks(page, PARTNER_REF);
    } finally {
      setFlag("reset");
    }

    const all = itemCount(await (await request.get(`${WIDGET}?limit=10`)).text());
    await page.goto(`${WIDGET}?limit=3`);
    await expect(page.getByRole("heading", { level: 1, name: HEADING })).toBeVisible();
    if (all > 0) await expect(page.getByRole("list", { name: "Openings" }).getByRole("listitem")).toHaveCount(Math.min(3, all));
  });
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
