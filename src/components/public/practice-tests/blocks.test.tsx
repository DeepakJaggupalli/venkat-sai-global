import type { ReactNode } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { on } = vi.hoisted(() => ({ on: new Set<string>() }));
vi.mock("@/modules/settings/feature-gate", () => ({ featureOn: vi.fn(async (key: string) => on.has(key)) }));

import { PracticeLanguageMissing, PracticeNextSteps, PracticeOnlyNote, PracticeTestsLink, PracticeTranslationNote, TradePracticeTests } from "./blocks";

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
}

/** Renders a tree that holds async server components (IfFeature), waiting for all of them. */
async function renderAsync(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

describe("practice test links on other pages", () => {
  beforeEach(() => on.clear());

  it("are hidden while practice tests are switched off", async () => {
    expect(renderToStaticMarkup(await TradePracticeTests({ tradeSlug: "welder" }))).toBe("");
    expect(renderToStaticMarkup(await PracticeTestsLink())).toBe("");
  });

  it("offer a trade's own test first, then site safety", async () => {
    on.add("site.practice_tests");
    const welder = renderToStaticMarkup(await TradePracticeTests({ tradeSlug: "welder" }));
    expect(welder).toContain("Practise for the trade test");
    expect(hrefs(welder)).toEqual(["/practice-tests/welder", "/practice-tests/site-safety"]);
    expect(hrefs(renderToStaticMarkup(await TradePracticeTests({ tradeSlug: "driver" })))).toEqual(["/practice-tests/site-safety"]);
  });

  it("link /book to the practice tests", async () => {
    on.add("site.practice_tests");
    expect(hrefs(renderToStaticMarkup(await PracticeTestsLink()))).toEqual(["/practice-tests"]);
  });
});

describe("practice test page blocks", () => {
  beforeEach(() => on.clear());

  it("show the practice-only note in the page language", () => {
    const html = renderToStaticMarkup(<PracticeOnlyNote labels={{ title: "ఇది ప్రాక్టీస్ కోసం మాత్రమే.", body: "ప్రశ్నలు సాధారణం." }} />);
    expect(html).toContain('role="note"');
    expect(html).toContain("<strong");
    expect(html).toContain("ఇది ప్రాక్టీస్ కోసం మాత్రమే.");
    expect(html).toContain("ప్రశ్నలు సాధారణం.");
  });

  it("label the next steps in the page language, each behind its own switch", async () => {
    const labels = { book: "ట్రేడ్ టెస్ట్ బుక్ చేయండి", sendCv: "మీ CV పంపండి, ఉచితం" };
    expect(hrefs(await renderAsync(<PracticeNextSteps labels={labels} />))).toEqual([]);
    on.add("site.bookings");
    on.add("site.quick_apply");
    const html = await renderAsync(<PracticeNextSteps labels={labels} />);
    expect(hrefs(html)).toEqual(["/book", "/send-cv"]);
    expect(html).toContain(labels.book);
    expect(html).toContain(labels.sendCv);
  });

  it("say when a translation was checked, in the page language, and link to the English version", () => {
    const html = renderToStaticMarkup(
      <PracticeTranslationNote locale="te" checkedOn="2026-11-02" englishHref="/practice-tests/welder?lang=en" text="ఈ అనువాదాన్ని {date}న తనిఖీ చేశారు." linkText="ఇంగ్లీష్‌లో చదవండి" />,
    );
    const date = new Intl.DateTimeFormat("te-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date("2026-11-02"));
    expect(html).toContain(`<time dateTime="2026-11-02">${date}</time>`);
    expect(html).toContain("ఈ అనువాదాన్ని ");
    expect(html).toContain("న తనిఖీ చేశారు.");
    expect(hrefs(html)).toEqual(["/practice-tests/welder?lang=en"]);
    expect(html).toContain('hrefLang="en"');
  });

  it("write the not-available note in the language the visitor asked for", () => {
    const html = renderToStaticMarkup(<PracticeLanguageMissing requested="te" text="ఈ టెస్ట్ ఇంకా తెలుగులో అందుబాటులో లేదు." />);
    expect(html).toContain('lang="te"');
    expect(html).toContain('data-testid="practice-language-missing"');
    expect(html).toContain("ఈ టెస్ట్ ఇంకా తెలుగులో అందుబాటులో లేదు.");
  });
});
