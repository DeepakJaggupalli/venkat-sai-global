import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PublicStory } from "@/modules/worker-stories/types";

import type { StoryCardLabels } from "./labels";
import { StoryCard } from "./story-card";

const labels: StoryCardLabels = {
  partStory: "My story",
  partHelped: "How Venkat Sai helped",
  partAdvice: "Advice for others",
  sharedOn: "Shared in {date}",
  ownWords: "In {name}'s own words",
  typoNote: "Our office corrected spelling only.",
  confirmedNote: "{name} agreed to a small wording change.",
  writtenIn: "Written in {language}",
  photoAlt: "Photo of {name}",
  languages: { en: "English", hi: "Hindi", te: "Telugu" },
};

const story: PublicStory = {
  id: "5b0e6a7e-1f61-4a4e-9a8f-2d3c4b5a6e7f",
  displayName: "Ravi",
  trade: "TIG welder",
  countryCode: "QA",
  countryName: "Qatar",
  story: "కంపెనీ నన్ను విమానాశ్రయంలో కలిసింది.\nక్యాంప్ శుభ్రంగా ఉంది.",
  helped: null,
  advice: "Carry your certificates.",
  locale: "te",
  hasPhoto: false,
  publishedAt: new Date("2026-11-20T08:00:00Z"),
  editKind: null,
};

describe("worker story card", () => {
  it("shows the worker's words in the language they wrote in, with a note on the page language", () => {
    const html = renderToStaticMarkup(<StoryCard story={story} labels={labels} locale="en" />);
    expect(html).toContain(`id="story-${story.id}"`);
    expect(html).toMatch(/<p lang="te" dir="auto"[^>]*>కంపెనీ/);
    expect(html).toContain("క్యాంప్ శుభ్రంగా ఉంది.");
    expect(html).toContain("Advice for others");
    expect(html).not.toContain("How Venkat Sai helped");
    expect(html).toContain("Written in Telugu");
    expect(html).toContain("November 2026");
    expect(html).toContain("In Ravi&#x27;s own words");
    expect(html).toContain("Qatar");
  });

  it("keeps the part labels in the page language and adds no landmarks", () => {
    const html = renderToStaticMarkup(<StoryCard story={story} labels={labels} locale="en" />);
    // Two parts, so exactly two elements marked Telugu: the worker's words, never a wrapper around the labels.
    expect(html.match(/lang="te"/g)).toHaveLength(2);
    expect(html).toMatch(/<p class="[^"]*">My story<\/p>/);
    expect(html).not.toContain("<section");
    expect(html).not.toContain("aria-label=");
  });

  it("drops the language note when the page is in the same language", () => {
    expect(renderToStaticMarkup(<StoryCard story={story} labels={labels} locale="te" />)).not.toContain("story-written-in");
  });

  it("shows the photo only through the gated story route, with alt text", () => {
    expect(renderToStaticMarkup(<StoryCard story={story} labels={labels} locale="en" />)).not.toContain("/stories/photo/");
    const html = renderToStaticMarkup(<StoryCard story={{ ...story, hasPhoto: true }} labels={labels} locale="en" />);
    expect(html).toContain('alt="Photo of Ravi"');
    expect(html).toContain(`/stories/photo/${story.id}?variant=thumb`);
  });

  it("says when our office corrected spelling or the worker agreed to a change", () => {
    expect(renderToStaticMarkup(<StoryCard story={{ ...story, editKind: "typo" }} labels={labels} locale="en" />)).toContain("Our office corrected spelling only.");
    expect(renderToStaticMarkup(<StoryCard story={{ ...story, editKind: "confirmed" }} labels={labels} locale="en" />)).toContain("Ravi agreed to a small wording change.");
    expect(renderToStaticMarkup(<StoryCard story={story} labels={labels} locale="en" />)).not.toContain("story-edit-note");
  });

  it("escapes whatever the worker typed", () => {
    const html = renderToStaticMarkup(<StoryCard story={{ ...story, story: "<script>alert(1)</script>", displayName: "<b>R</b>" }} labels={labels} locale="en" />);
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>R</b>");
  });
});
