import { describe, expect, it } from "vitest";

import type { PosterCard } from "@/components/public/requirements/data";
import { tradeBySlug } from "@/modules/seo-landing/registry";

import type { WidgetOptions } from "./schemas";
import { buildWidgetView, noticeView, pickOpenings, tradesLine } from "./view";

const OPTIONS: WidgetOptions = { limit: 5, trade: null, country: null, theme: "light", ref: null };

function poster(overrides: Partial<PosterCard> = {}): PosterCard {
  return {
    id: "p1",
    slug: "dubai-mechanical-helper",
    href: "/requirements/dubai-mechanical-helper",
    title: "Dubai - Mechanical helper",
    summary: null,
    countryCode: "AE",
    countryName: "United Arab Emirates",
    companyName: null,
    trades: [{ trade: "Mechanical helper", pay: "1200 AED" }],
    benefits: [],
    description: null,
    applyBy: null,
    publishedAt: new Date("2026-11-30T06:00:00Z"),
    poster: null,
    alt: "Recruitment poster",
    ...overrides,
  };
}

const welder = tradeBySlug("welder")!;

describe("pickOpenings", () => {
  const posters = [
    poster({ id: "a", title: "Saudi project", trades: [{ trade: "6G Welder", pay: null }] }),
    poster({ id: "b", title: "Dubai - Mechanical helper" }),
    poster({ id: "c", title: "Welding foreman for Qatar", trades: [] }),
    poster({ id: "d", title: "Arc search technician", trades: [{ trade: "Researcher", pay: null }] }),
  ];

  it("keeps the newest first and stops at the limit", () => {
    expect(pickOpenings(posters, { limit: 2 }).map((p) => p.id)).toEqual(["a", "b"]);
    expect(pickOpenings(posters, { limit: 0 })).toEqual([]);
  });

  it("matches a trade on the start of words in the title or trade lines", () => {
    expect(pickOpenings(posters, { trade: welder, limit: 10 }).map((p) => p.id)).toEqual(["a", "c"]);
  });
});

describe("tradesLine", () => {
  it("names up to three trades and counts the rest", () => {
    expect(tradesLine([{ trade: "Welder" }, { trade: " Pipe fitter " }])).toBe("Welder, Pipe fitter");
    expect(tradesLine(["Welder", "Pipe fitter", "Rigger", "Scaffolder", "Driver"].map((trade) => ({ trade })))).toBe("Welder, Pipe fitter, Rigger and 2 more");
  });

  it("is null without trade lines", () => {
    expect(tradesLine([])).toBeNull();
    expect(tradesLine([{ trade: "  " }])).toBeNull();
  });
});

describe("buildWidgetView", () => {
  it("lists openings with tracked links, flag, trades and the posted time", () => {
    const view = buildWidgetView({ options: { ...OPTIONS, ref: "aditya-iti" }, posters: [poster()] });
    expect(view.kind).toBe("list");
    if (view.kind !== "list") return;
    expect(view.scope).toBeNull();
    expect(view.seeAllHref).toBe("/requirements?utm_source=job_widget&utm_medium=embed&utm_campaign=aditya-iti");
    expect(view.openings).toEqual([
      {
        id: "p1",
        title: "Dubai - Mechanical helper",
        href: "/requirements/dubai-mechanical-helper?utm_source=job_widget&utm_medium=embed&utm_campaign=aditya-iti",
        countryName: "United Arab Emirates",
        flag: "/flags/ae.svg",
        trades: "Mechanical helper",
        postedAt: "2026-11-30T06:00:00.000Z",
        posted: expect.stringMatching(/ago$/),
      },
    ]);
  });

  it("describes the filter and keeps the country on See all openings", () => {
    const view = buildWidgetView({ options: { ...OPTIONS, country: "SA", trade: "welder" }, posters: [poster({ countryCode: "SA", countryName: "Saudi Arabia", trades: [{ trade: "Welder", pay: null }] })], trade: welder });
    expect(view).toMatchObject({ kind: "list", scope: "Welder · Saudi Arabia", seeAllHref: "/requirements?country=SA&utm_source=job_widget&utm_medium=embed" });
  });

  it("has no flag for a country without a flag file", () => {
    const view = buildWidgetView({ options: OPTIONS, posters: [poster({ countryCode: "ZZ", countryName: "Elsewhere" })] });
    expect(view.kind === "list" && view.openings[0]?.flag).toBeNull();
  });

  it("is the empty notice when nothing matches", () => {
    expect(buildWidgetView({ options: { ...OPTIONS, theme: "dark" }, posters: [poster()], trade: welder })).toEqual({
      kind: "notice",
      theme: "dark",
      reason: "empty",
      homeHref: "/?utm_source=job_widget&utm_medium=embed",
    });
    expect(buildWidgetView({ options: OPTIONS, posters: [] })).toMatchObject({ kind: "notice", reason: "empty" });
  });
});

describe("noticeView", () => {
  it("links to the home page with the partner as campaign", () => {
    expect(noticeView({ theme: "light", ref: "aditya-iti" }, "unavailable")).toEqual({
      kind: "notice",
      theme: "light",
      reason: "unavailable",
      homeHref: "/?utm_source=job_widget&utm_medium=embed&utm_campaign=aditya-iti",
    });
  });
});
