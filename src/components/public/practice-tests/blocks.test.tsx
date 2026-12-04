import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { on } = vi.hoisted(() => ({ on: new Set<string>() }));
vi.mock("@/modules/settings/feature-gate", () => ({ featureOn: vi.fn(async (key: string) => on.has(key)) }));

import { PracticeTestsLink, TradePracticeTests } from "./blocks";

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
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
