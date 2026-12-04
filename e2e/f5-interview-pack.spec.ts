import { readFile } from "node:fs/promises";

import { expect as baseExpect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

import { openDialog, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { hasCredentials, missingCredentials } from "./support";

/**
 * Interview-day candidate pack (ops.interview_packs): staff open a new interview day, book two people on it and
 * download everyone's pages as one PDF from /admin/bookings/<id>/pack; signed-out requests never get the PDF.
 * The first person sent a CV from the website with the same name and number, so their CV is attached; nothing is on
 * file for the second (random number), who gets the one-page booking summary. The spec makes its own date (unique
 * title) and cancels it at the end, which also takes it off /book.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** The pack's own pages (cover, summaries) are A4; the CV sent below is US Letter, so its pages are easy to spot. */
const A4 = "595x842";
const LETTER: [number, number] = [612, 792];
const CV_PAGES = 2;

/** YYYY-MM-DD `days` from now (a few days ahead is in the future at the venue whatever the runner's time zone). */
function dateAhead(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** A valid Indian mobile number, different for each person and run. */
function mobile(i: number): string {
  return `98${String((Date.now() + i * 7919) % 100_000_000).padStart(8, "0")}`;
}

async function letterSizeCv(name: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= CV_PAGES; i++) doc.addPage(LETTER).drawText(`${name}, CV page ${i}`, { x: 72, y: 700, size: 14 });
  return Buffer.from(await doc.save());
}

function pageSizes(pdf: PDFDocument): string[] {
  return pdf.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`);
}

test.describe("interview-day candidate pack", () => {
  test.skip(!hasCredentials("admin"), missingCredentials("admin"));
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: { width: 1440, height: 900 } });

  test("staff download one PDF with everyone booked; signed-out requests get no PDF", async ({ page, playwright, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const stamp = unique();
    const title = `E2E interview pack ${stamp}`;
    const date = dateAhead(14);
    const people = [
      { name: `E2E Pack Person A ${stamp}`, phone: mobile(0) },
      { name: `E2E Pack Person B ${stamp}`, phone: mobile(1) },
    ];
    // Booking order: A (with the CV), then B. Cover, A's CV pages, B's summary page.
    const expectedSizes = [A4, ...Array<string>(CV_PAGES).fill(LETTER.join("x")), A4];

    await test.step("the first person sends a CV from the website", async () => {
      const visitor = await playwright.request.newContext({ baseURL });
      const sent = await visitor.post("/send-cv/submit", {
        headers: { origin: new URL(baseURL!).origin, accept: "application/json" },
        multipart: {
          name: people[0]!.name,
          phone: people[0]!.phone,
          trade: "other",
          tradeOther: "Pipe welder 6G",
          consentToContact: "true",
          cv: { name: "cv.pdf", mimeType: "application/pdf", buffer: await letterSizeCv(people[0]!.name) },
        },
      });
      expect(sent.status(), await sent.text()).toBe(200);
      expect((await sent.json()).data.hasCv).toBe(true);
      await visitor.dispose();
    });

    await test.step("open a new interview day", async () => {
      await signInAs(page, "admin", "/admin/bookings/new");
      await expect(page.getByRole("heading", { level: 1, name: "New trade test or training date" })).toBeVisible();
      // The employer fields appear once the page is hydrated and the type is switched.
      await expect(async () => {
        await page.getByRole("radio", { name: "Interview day" }).check();
        await expect(page.getByLabel("Employer")).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 60_000 });
      await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
      // Exact: the "Trade test" type is labelled "Trade" too.
      await page.getByRole("textbox", { name: "Trade", exact: true }).fill("Pipe welder 6G");
      await page.getByLabel("Employer").fill("E2E Employer Co");
      await page.getByLabel("Country of the jobs").selectOption("SA");
      await page.getByLabel(/^Date/).fill(date);
      await page.getByLabel("Start time").fill("09:30");
      await page.getByLabel("End time").fill("13:00");
      await page.getByLabel("Seats").fill("10");
      await page.getByRole("button", { name: "Open for booking" }).click();
      await page.waitForURL(new RegExp(`/admin/bookings/${UUID}\\?created=1$`), { timeout: 60_000 });
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    });
    const slotId = new URL(page.url()).pathname.split("/").pop()!;
    const packPath = `/admin/bookings/${slotId}/pack`;
    const packButton = page.getByTestId("download-candidate-pack");

    // Nobody booked yet: no pack to download.
    await expect(page.getByRole("heading", { name: "People booked (0)" })).toBeVisible();
    await expect(packButton).toHaveCount(0);

    await test.step("book two people", async () => {
      for (const person of people) {
        await openDialog(page, page.getByTestId("add-booking"));
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Name").fill(person.name);
        await dialog.getByLabel("Mobile / WhatsApp number").fill(person.phone);
        await dialog.getByRole("checkbox").check();
        await dialog.getByRole("button", { name: "Book", exact: true }).click();
        await expect(dialog).toBeHidden();
        await expect(page.getByRole("row", { name: new RegExp(person.name) })).toBeVisible();
      }
      await expect(page.getByRole("heading", { name: `People booked (${people.length})` })).toBeVisible();
    });

    await test.step("the pack button downloads one PDF: the cover, the CV sent, then a summary page", async () => {
      await expect(packButton).toBeVisible();
      await expect(packButton).toHaveText("Download candidate pack (PDF)");
      await expect(packButton).toHaveAttribute("href", packPath);
      const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), packButton.click()]);
      expect(download.suggestedFilename()).toMatch(new RegExp(`^interview-pack-vsg-slt-\\d+-${date}\\.pdf$`));
      const pdf = await PDFDocument.load(await readFile(await download.path()));
      expect(pdf.getPageCount()).toBeGreaterThan(1);
      expect(pageSizes(pdf), "cover (A4), the CV's own Letter pages, the other person's summary (A4)").toEqual(expectedSizes);
      expect(pdf.getTitle()).toBe(`Interview day candidate pack - ${title}`);
    });

    await test.step("the response is a private PDF attachment", async () => {
      const response = await page.request.get(packPath, { timeout: 120_000 });
      expect(response.status()).toBe(200);
      const headers = response.headers();
      expect(headers["content-type"]).toBe("application/pdf");
      expect(headers["content-disposition"]).toMatch(new RegExp(`^attachment; filename="interview-pack-vsg-slt-\\d+-${date}\\.pdf"$`));
      expect(headers["cache-control"]).toContain("no-store");
      expect(pageSizes(await PDFDocument.load(await response.body()))).toEqual(expectedSizes);
    });

    await test.step("signed-out requests do not get the PDF", async () => {
      // No session: the proxy sends the browser to sign in.
      const anonymous = await playwright.request.newContext({ baseURL });
      const signedOut = await anonymous.get(packPath, { maxRedirects: 0 });
      expect(signedOut.status()).toBe(307);
      expect(signedOut.headers()["location"]).toContain(`/sign-in?returnTo=${encodeURIComponent(packPath)}`);
      expect(signedOut.headers()["content-type"] ?? "").not.toContain("application/pdf");
      await anonymous.dispose();

      // A stale or made-up session cookie passes the proxy's shortcut: the route itself refuses.
      const forged = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: "vsg_session=not-a-real-session" } });
      const refused = await forged.get(packPath, { maxRedirects: 0 });
      expect(refused.status()).toBe(401);
      expect(refused.headers()["content-type"] ?? "").not.toContain("application/pdf");
      expect((await refused.body()).subarray(0, 4).toString()).not.toBe("%PDF");
      await forged.dispose();
    });

    await test.step("cancelling the date removes the pack", async () => {
      await openDialog(page, page.getByTestId("slot-cancel"));
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Reason").fill("E2E test date, no longer needed.");
      await dialog.getByRole("button", { name: "Cancel this date" }).click();
      await expect(page.getByTestId("people-to-inform")).toBeVisible();
      await expect(packButton).toHaveCount(0);
      const response = await page.request.get(packPath);
      expect(response.status()).toBe(404);
      expect(response.headers()["content-type"] ?? "").not.toContain("application/pdf");
    });

    expect(serverErrors()).toEqual([]);
  });
});
