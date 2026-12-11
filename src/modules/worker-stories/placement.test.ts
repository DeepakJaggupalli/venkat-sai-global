import { describe, expect, it } from "vitest";

import { countryPageFor, guessTradeSlug, isTradePageSlug, storyPagePaths, tradePageOptions } from "./placement";

describe("trade and country pages for a story", () => {
  it("guesses the trade page from what the worker typed", () => {
    expect(guessTradeSlug("Welder")).toBe("welder");
    expect(guessTradeSlug("TIG welder")).toBe("welder");
    expect(guessTradeSlug("pipe fitters")).toBe("pipe-fitter");
    expect(guessTradeSlug("Software tester")).toBeNull();
    expect(guessTradeSlug("")).toBeNull();
    expect(guessTradeSlug(null)).toBeNull();
  });

  it("accepts only trade pages of the registry", () => {
    expect(isTradePageSlug("welder")).toBe(true);
    expect(isTradePageSlug("astronaut")).toBe(false);
    expect(isTradePageSlug(null)).toBe(false);
    expect(tradePageOptions().some((o) => o.slug === "welder" && o.name.length > 0)).toBe(true);
  });

  it("finds the country page of a Gulf country code only", () => {
    expect(countryPageFor("qa")).toEqual({ name: expect.any(String), slug: "qatar" });
    expect(countryPageFor("FR")).toBeNull();
    expect(countryPageFor(null)).toBeNull();
  });

  it("lists every page to refresh after a change", () => {
    expect(storyPagePaths({ onTradePage: false, tradeSlug: null, onCountryPage: false, countryCode: null })).toEqual(["/stories", "/success-stories"]);
    expect(storyPagePaths({ onTradePage: true, tradeSlug: "welder", onCountryPage: true, countryCode: "AE" })).toEqual(["/stories", "/success-stories", "/trade-jobs/welder", "/jobs-abroad/uae"]);
    expect(storyPagePaths({ onTradePage: true, tradeSlug: "astronaut", onCountryPage: true, countryCode: "FR" })).toEqual(["/stories", "/success-stories"]);
  });
});
