import { describe, expect, it } from "vitest";

import {
  addsNumbers,
  changedWords,
  changesNumbers,
  checkinStoryPath,
  displayNameFor,
  editDistance,
  initialsOf,
  isLikelyTypo,
  isPubliclyVisible,
  isTypoOnlyEdit,
  isTypoOnlyText,
  mentionsMoney,
  nextStoryStatus,
  numbersIn,
  proposalAddsNumbers,
  storyAskPath,
  storyTabOf,
  storyViewHref,
  type StoryPlacementFlags,
} from "./rules";

describe("names", () => {
  it("shows the first name or the initials, made from the CV name", () => {
    expect(displayNameFor("Ravi Kumar Reddy", "first_name")).toBe("Ravi");
    expect(displayNameFor("K. Ravi Kumar", "first_name")).toBe("Ravi");
    expect(displayNameFor("Ravi Kumar Reddy", "initials")).toBe("R. K. R.");
    expect(displayNameFor("", "initials")).toBe("");
    expect(displayNameFor("   ", "first_name")).toBe("");
  });

  it("keeps at most three initials and ignores dots and commas", () => {
    expect(initialsOf("k. ravi kumar reddy")).toBe("K. R. K.");
    expect(initialsOf("Ravi, Kumar")).toBe("R. K.");
  });

  it("takes whole letters of Hindi and Telugu names", () => {
    expect(initialsOf("रवि कुमार")).toBe("र. कु.");
    expect(initialsOf("రవి కుమార్")).toBe("ర. కు.");
  });
});

describe("numbers and money", () => {
  it("reads numbers in any script and currency words as amount tokens", () => {
    expect(numbersIn("I earn 1,500 riyals")).toEqual(["1500", "riyal"]);
    expect(numbersIn("वेतन १५०० रुपये")).toEqual(["1500", "रुपये"]);
    expect(numbersIn(null)).toEqual([]);
  });

  it("finds a changed, added or removed number", () => {
    expect(changesNumbers("I worked 2 years", "I worked 3 years")).toBe(true);
    expect(changesNumbers("I worked 2 years", "I worked two years")).toBe(true);
    expect(changesNumbers("Salary 1,200 AED", "Salary 1200 AED")).toBe(false);
  });

  it("allows a suggestion to drop a number but never to add one", () => {
    expect(addsNumbers("I got 1500 riyals", "I got my pay")).toBe(false);
    expect(addsNumbers("I got my pay", "I got 1500 riyals")).toBe(true);
    expect(addsNumbers("2 years", "2 years and 3 months")).toBe(true);
    expect(proposalAddsNumbers({ story: "Good work", helped: null, advice: null }, { story: "Good work", helped: "They paid 100 dollars", advice: null })).toBe(true);
  });

  it("flags stories that talk about pay or fees for staff", () => {
    expect(mentionsMoney("The salary came on time")).toBe(true);
    expect(mentionsMoney("मुझे वेतन समय पर मिला")).toBe(true);
    expect(mentionsMoney("జీతం సమయానికి వచ్చింది")).toBe(true);
    expect(mentionsMoney("The team was friendly")).toBe(false);
    expect(mentionsMoney(null)).toBe(false);
  });
});

describe("typo-only fixes", () => {
  it("allows spelling, case, punctuation and a split word", () => {
    expect(isTypoOnlyText("The compny was very helpfull", "The company was very helpful.")).toBe(true);
    expect(isTypoOnlyText("i went to qatar", "I went to Qatar")).toBe(true);
    expect(isTypoOnlyText("They helped alot with the visa", "They helped a lot with the visa")).toBe(true);
    expect(isTypoOnlyText("same", "same")).toBe(true);
  });

  it("allows swapped letters, a joined word and an apostrophe in a negation", () => {
    expect(isTypoOnlyText("I went teh next day", "I went the next day")).toBe(true);
    expect(isTypoOnlyText("Please recieve them well", "Please receive them well")).toBe(true);
    expect(isTypoOnlyText("hte camp was clean", "the camp was clean")).toBe(true);
    expect(isTypoOnlyText("I thank every one at the office", "I thank everyone at the office")).toBe(true);
    expect(isTypoOnlyText("I dont regret coming", "I don't regret coming")).toBe(true);
    expect(isTypoOnlyText("I went Doha in March", "I went to Doha in March")).toBe(true);
  });

  it("refuses changes of meaning, numbers, negations and whole words", () => {
    expect(isTypoOnlyText("The food was good", "The food was bad")).toBe(false);
    expect(isTypoOnlyText("I was happy here", "I was unhappy here")).toBe(false);
    expect(isTypoOnlyText("They did not pay on time", "They did pay on time")).toBe(false);
    expect(isTypoOnlyText("I worked 2 years", "I worked 3 years")).toBe(false);
    expect(isTypoOnlyText("Good team", "Good team and excellent managers")).toBe(false);
    expect(isTypoOnlyText("Some text here", "")).toBe(false);
  });

  it("refuses a word swapped for another word that looks close", () => {
    expect(isTypoOnlyText("The agent cheated me and the camp food was poor.", "The agent cheered me and the camp food was good.")).toBe(false);
    expect(isTypoOnlyText("I was sad there", "I was glad there")).toBe(false);
    expect(isTypoOnlyText("The salary was late", "The salary was safe")).toBe(false);
    expect(isTypoOnlyText("The camp was worse", "The camp was wise")).toBe(false);
  });

  it("refuses adding or removing a word that is not a filler word", () => {
    expect(isTypoOnlyText("The camp had bad food", "The camp had food")).toBe(false);
    expect(isTypoOnlyText("I got all my pay", "I got my pay")).toBe(false);
    expect(isTypoOnlyText("I was paid by them", "I paid by them")).toBe(false);
  });

  it("tells keyboard slips from other words", () => {
    expect(isLikelyTypo("compny", "company")).toBe(true);
    expect(isLikelyTypo("teh", "the")).toBe(true);
    expect(isLikelyTypo("acomodation", "accommodation")).toBe(true);
    expect(isLikelyTypo("poor", "good")).toBe(false);
    expect(isLikelyTypo("cheated", "cheered")).toBe(false);
    expect(editDistance("recieve", "receive")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
  });

  it("checks every part of the story", () => {
    const before = { story: "The compny was good to me", helped: "Visa help", advice: null };
    expect(isTypoOnlyEdit(before, { ...before, story: "The company was good to me" })).toBe(true);
    expect(isTypoOnlyEdit(before, { ...before, advice: "Bring warm clothes" })).toBe(false);
  });

  it("lists the words that changed for the staff preview", () => {
    expect(changedWords("The compny was good", "The company was very good")).toEqual([
      { from: "compny", to: "company" },
      { from: null, to: "very" },
    ]);
    expect(changedWords("Good team", "Good")).toEqual([{ from: "team", to: null }]);
    expect(changedWords("Same words", "Same words")).toEqual([]);
  });
});

describe("statuses", () => {
  it("allows only the documented moves", () => {
    expect(nextStoryStatus("pending", "approve")).toBe("approved");
    expect(nextStoryStatus("rejected", "approve")).toBe("approved");
    expect(nextStoryStatus("approved", "approve")).toBeNull();
    expect(nextStoryStatus("approved", "reject")).toBe("rejected");
    expect(nextStoryStatus("pending", "propose")).toBe("awaiting_worker");
    expect(nextStoryStatus("approved", "propose")).toBeNull();
    expect(nextStoryStatus("awaiting_worker", "accept_wording")).toBe("approved");
    expect(nextStoryStatus("awaiting_worker", "decline_wording")).toBe("pending");
    expect(nextStoryStatus("awaiting_worker", "expire_wording")).toBe("pending");
    expect(nextStoryStatus("pending", "accept_wording")).toBeNull();
    expect(nextStoryStatus("rejected", "withdraw")).toBe("withdrawn");
    expect(nextStoryStatus("withdrawn", "withdraw")).toBeNull();
    expect(nextStoryStatus("withdrawn", "approve")).toBeNull();
  });

  const live: StoryPlacementFlags = { status: "approved", consentToPublish: true, onStoriesPage: true, onTradePage: true, tradeSlug: "welder", onCountryPage: true, countryCode: "QA" };

  it("is public only when approved, consented and placed on a page", () => {
    expect(isPubliclyVisible(live)).toBe(true);
    expect(isPubliclyVisible({ ...live, status: "pending" })).toBe(false);
    expect(isPubliclyVisible({ ...live, consentToPublish: false })).toBe(false);
    expect(isPubliclyVisible({ ...live, onStoriesPage: false, onTradePage: false, onCountryPage: false })).toBe(false);
    expect(isPubliclyVisible({ ...live, onStoriesPage: false, tradeSlug: null, onCountryPage: false })).toBe(false);
  });

  it("checks one page when asked", () => {
    expect(isPubliclyVisible(live, { kind: "trade", slug: "welder" })).toBe(true);
    expect(isPubliclyVisible(live, { kind: "trade", slug: "electrician" })).toBe(false);
    expect(isPubliclyVisible(live, { kind: "country", code: "qa" })).toBe(true);
    expect(isPubliclyVisible({ ...live, onStoriesPage: false }, { kind: "stories" })).toBe(false);
  });

  it("files each story under one staff tab", () => {
    expect(storyTabOf({ ...live, status: "pending" })).toBe("pending");
    expect(storyTabOf({ ...live, status: "awaiting_worker" })).toBe("waiting");
    expect(storyTabOf(live)).toBe("live");
    expect(storyTabOf({ ...live, onStoriesPage: false, onTradePage: false, onCountryPage: false })).toBe("approved_hidden");
    expect(storyTabOf({ ...live, status: "withdrawn" })).toBe("closed");
    expect(storyTabOf({ ...live, status: "rejected" })).toBe("closed");
  });
});

describe("paths", () => {
  it("builds the check-in story and staff WhatsApp paths", () => {
    expect(checkinStoryPath("ABCD1234EFGH")).toBe("/checkin/ABCD1234EFGH/story");
    expect(checkinStoryPath("ABCD1234EFGH", "te")).toBe("/checkin/ABCD1234EFGH/story?lang=te");
    expect(storyAskPath("5b0e6a7e-1f61-4a4e-9a8f-2d3c4b5a6e7f", "confirm")).toBe("/admin/reviews/stories/ask/5b0e6a7e-1f61-4a4e-9a8f-2d3c4b5a6e7f?kind=confirm");
  });

  it("links the worker to the page that shows the card, in their language on /stories", () => {
    const id = "5b0e6a7e-1f61-4a4e-9a8f-2d3c4b5a6e7f";
    expect(storyViewHref(id, { kind: "stories", page: 1 }, "en")).toBe(`/stories#story-${id}`);
    expect(storyViewHref(id, { kind: "stories", page: 3 }, "te")).toBe(`/stories?lang=te&page=3#story-${id}`);
    expect(storyViewHref(id, { kind: "page", path: "/trade-jobs/welder" }, "hi")).toBe(`/trade-jobs/welder#story-${id}`);
  });
});
