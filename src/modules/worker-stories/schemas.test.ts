import { describe, expect, it } from "vitest";

import { STORY_MAX, STORY_PART_MAX } from "./rules";
import { publicStoryFiltersSchema, storyChoicesSchema, storyPlacementSchema, storyProposeSchema, storySubmitSchema, storyWithdrawSchema } from "./schemas";

const ID = "5b0e6a7e-1f61-4a4e-9a8f-2d3c4b5a6e7f";
const STORY = "The company met me at the airport and the camp was clean.";

const base = {
  via: "portal",
  story: STORY,
  trade: "  TIG   welder ",
  locale: "te",
  nameStyle: "first_name",
  consentToPublish: "on",
};

const errorOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) => result.error?.issues[0]?.message;

describe("story form", () => {
  it("accepts a portal story and tidies the trade", () => {
    const parsed = storySubmitSchema.parse(base);
    expect(parsed).toMatchObject({ via: "portal", trade: "TIG welder", locale: "te", nameStyle: "first_name", showPhoto: false, consentToPublish: true });
    expect(parsed.helped).toBeUndefined();
  });

  it("needs a valid check-in code for the check-in link, upper-cased", () => {
    expect(storySubmitSchema.parse({ ...base, via: "checkin", code: "abcd1234efgh" })).toMatchObject({ via: "checkin", code: "ABCD1234EFGH" });
    expect(errorOf(storySubmitSchema.safeParse({ ...base, via: "checkin", code: "short" }))).toBe("error.link_expired");
    expect(errorOf(storySubmitSchema.safeParse({ ...base, via: "someone" }))).toBe("error.generic");
  });

  it("needs the publication consent ticked", () => {
    expect(errorOf(storySubmitSchema.safeParse({ ...base, consentToPublish: undefined }))).toBe("error.consent_required");
    expect(errorOf(storySubmitSchema.safeParse({ ...base, consentToPublish: "off" }))).toBe("error.consent_required");
  });

  it("counts Windows line breaks once and checks the lengths after tidying", () => {
    const lines = `${"a".repeat(STORY_MAX / 2 - 1)}\r\n${"b".repeat(STORY_MAX / 2)}`;
    expect(storySubmitSchema.parse({ ...base, story: lines }).story).toBe(lines.replace("\r\n", "\n"));
    expect(errorOf(storySubmitSchema.safeParse({ ...base, story: "Too short   \r\n" }))).toBe("error.story_short");
    expect(errorOf(storySubmitSchema.safeParse({ ...base, story: "x".repeat(STORY_MAX + 1) }))).toBe("error.story_long");
    expect(errorOf(storySubmitSchema.safeParse({ ...base, advice: "y".repeat(STORY_PART_MAX + 1) }))).toBe("error.part_long");
    expect(storySubmitSchema.parse({ ...base, helped: "   \r\n  " }).helped).toBeUndefined();
  });

  it("checks the language, name style, trade and country", () => {
    expect(errorOf(storySubmitSchema.safeParse({ ...base, locale: "fr" }))).toBe("error.locale");
    expect(errorOf(storySubmitSchema.safeParse({ ...base, nameStyle: "full_name" }))).toBe("error.name_style");
    expect(errorOf(storySubmitSchema.safeParse({ ...base, trade: " x " }))).toBe("error.trade");
    expect(errorOf(storySubmitSchema.safeParse({ ...base, countryCode: "Qatar" }))).toBe("error.country");
    expect(storySubmitSchema.parse({ ...base, countryCode: "qa" }).countryCode).toBe("QA");
    expect(storySubmitSchema.parse({ ...base, countryCode: "" }).countryCode).toBeUndefined();
  });

  it("accepts the honeypot field (the service checks it) and ignores an unknown page language", () => {
    expect(storySubmitSchema.parse({ ...base, website: "http://spam.example" }).website).toBe("http://spam.example");
    expect(storySubmitSchema.parse({ ...base, lang: "xx" }).lang).toBeUndefined();
  });
});

describe("worker choices", () => {
  it("needs the story id and an explicit confirmation to withdraw", () => {
    expect(storyChoicesSchema.parse({ via: "portal", storyId: ID, nameStyle: "initials" })).toMatchObject({ nameStyle: "initials", showPhoto: false });
    expect(storyWithdrawSchema.safeParse({ via: "portal", storyId: ID }).success).toBe(false);
    expect(storyWithdrawSchema.safeParse({ via: "checkin", code: "ABCD1234EFGH", storyId: ID, confirm: "yes" }).success).toBe(true);
  });
});

describe("staff forms", () => {
  it("accepts only trade page slugs and reads checkboxes", () => {
    expect(storyPlacementSchema.parse({ id: ID, onStoriesPage: "on", tradeSlug: "" })).toMatchObject({ onStoriesPage: true, onTradePage: false, tradeSlug: undefined, pinned: false });
    expect(storyPlacementSchema.safeParse({ id: ID, tradeSlug: "Welder Page" }).success).toBe(false);
  });

  it("tidies suggested wording like the worker form", () => {
    expect(storyProposeSchema.parse({ id: ID, story: `${STORY}  \r\n` }).story).toBe(STORY);
    expect(storyProposeSchema.safeParse({ id: ID, story: "Short" }).success).toBe(false);
  });

  it("whitelists the public filters", () => {
    expect(publicStoryFiltersSchema.parse({ trade: "welder", country: "qa" })).toEqual({ trade: "welder", country: "QA" });
    expect(publicStoryFiltersSchema.parse({ trade: "<script>", country: "Qatar" })).toEqual({ trade: undefined, country: undefined });
  });
});
