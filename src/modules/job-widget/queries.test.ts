import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PosterCard } from "@/components/public/requirements/data";

const NAMES = new Map([["SA", "Saudi Arabia"]]);
const ASSETS = {};

// The posters stand in for their CMS entries: the card mapping (toPosterCard) is the requirements module's own.
const data = vi.hoisted(() => ({
  loadPosterCountries: vi.fn(),
  countryNames: vi.fn(),
  toPosterCard: vi.fn((entry: unknown) => entry),
}));
const content = vi.hoisted(() => ({ getPublishedEntries: vi.fn() }));
const switches = vi.hoisted(() => ({ on: new Set<string>() }));

vi.mock("@/components/public/requirements/data", () => data);
vi.mock("@/modules/content/queries", () => content);
vi.mock("@/modules/settings", () => ({ isFeatureEnabled: vi.fn(async (key: string) => switches.on.has(key)) }));

import { loadWidgetView, widgetBuilderChoices } from "./queries";
import type { WidgetOptions } from "./schemas";

const OPTIONS: WidgetOptions = { limit: 2, trade: null, country: null, theme: "light", ref: null };

function poster(id: string, title: string, trade: string): PosterCard {
  return {
    id,
    slug: id,
    href: `/requirements/${id}`,
    title,
    summary: null,
    countryCode: "SA",
    countryName: "Saudi Arabia",
    companyName: null,
    trades: [{ trade, pay: null }],
    benefits: [],
    description: null,
    applyBy: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    poster: null,
    alt: "",
  };
}

const page = (items: PosterCard[]) => ({ items, assets: ASSETS, references: {}, total: items.length, page: 1, pageSize: 48, pageCount: 1 });

beforeEach(() => {
  vi.clearAllMocks();
  switches.on = new Set(["site.job_widget", "site.requirements"]);
  data.countryNames.mockResolvedValue(NAMES);
});

describe("loadWidgetView", () => {
  it("shows the neutral box without loading posters while the widget or the requirements page is off", async () => {
    for (const off of ["site.job_widget", "site.requirements"]) {
      switches.on = new Set(["site.job_widget", "site.requirements"].filter((k) => k !== off));
      await expect(loadWidgetView(OPTIONS)).resolves.toMatchObject({ kind: "notice", reason: "unavailable" });
    }
    expect(content.getPublishedEntries).not.toHaveBeenCalled();
  });

  it("loads only as many posters as it shows without a trade filter", async () => {
    const a = poster("a", "Riyadh - Driver", "Driver");
    content.getPublishedEntries.mockResolvedValue(page([a]));
    const view = await loadWidgetView({ ...OPTIONS, country: "SA" });
    expect(content.getPublishedEntries).toHaveBeenCalledWith("requirement_posts", { category: "SA", pageSize: 2 });
    expect(data.toPosterCard).toHaveBeenCalledWith(a, ASSETS, NAMES);
    expect(view).toMatchObject({ kind: "list", scope: "Saudi Arabia", openings: [{ id: "a" }] });
  });

  it("checks the newest posters for the trade and keeps the matching ones", async () => {
    content.getPublishedEntries.mockResolvedValue(page([poster("a", "Riyadh - Driver", "Driver"), poster("b", "Jubail shutdown", "6G Welder"), poster("c", "Dammam", "Welding helper")]));
    const view = await loadWidgetView({ ...OPTIONS, trade: "welder" });
    expect(content.getPublishedEntries).toHaveBeenCalledWith("requirement_posts", { category: undefined, pageSize: 48 });
    expect(view).toMatchObject({ kind: "list", scope: "Welder", openings: [{ id: "b" }, { id: "c" }] });
  });

  it("ignores a trade it does not know", async () => {
    content.getPublishedEntries.mockResolvedValue(page([poster("a", "Riyadh - Driver", "Driver")]));
    await expect(loadWidgetView({ ...OPTIONS, trade: "astronaut" })).resolves.toMatchObject({ kind: "list", scope: null });
    expect(content.getPublishedEntries).toHaveBeenCalledWith("requirement_posts", { category: undefined, pageSize: 2 });
  });

  it("shows the empty box when nothing matches", async () => {
    content.getPublishedEntries.mockResolvedValue(page([]));
    await expect(loadWidgetView(OPTIONS)).resolves.toMatchObject({ kind: "notice", reason: "empty" });
  });

  it("lets a failed poster load reach the route (an uncached notice) instead of showing a cacheable empty box", async () => {
    content.getPublishedEntries.mockRejectedValue(new Error("statement timeout"));
    await expect(loadWidgetView(OPTIONS)).rejects.toThrow("statement timeout");
  });
});

describe("widgetBuilderChoices", () => {
  it("offers every trade and the Gulf countries plus countries with live posters, by name", async () => {
    data.loadPosterCountries.mockResolvedValue([{ code: "MY", name: "Malaysia" }]);
    data.countryNames.mockResolvedValue(new Map([["AE", "United Arab Emirates"], ["MY", "Malaysia"], ["SA", "Saudi Arabia"]]));
    const { trades, countries } = await widgetBuilderChoices();
    expect(trades).toContainEqual({ value: "welder", label: "Welder" });
    expect(trades.map((t) => t.label)).toEqual([...trades.map((t) => t.label)].sort((a, b) => a.localeCompare(b)));
    expect(countries.map((c) => c.value)).toEqual(expect.arrayContaining(["AE", "SA", "QA", "KW", "OM", "BH", "MY"]));
    expect(countries.find((c) => c.value === "MY")).toEqual({ value: "MY", label: "Malaysia" });
    // Without a taxonomy name the code is shown.
    expect(countries.find((c) => c.value === "QA")).toEqual({ value: "QA", label: "QA" });
  });
});
