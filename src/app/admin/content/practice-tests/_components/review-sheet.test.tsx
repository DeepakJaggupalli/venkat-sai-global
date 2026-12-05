import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { practiceTestBySlug } from "@/modules/practice-tests/content";
import { findTranslation, practiceTranslationStatus, reviewCode } from "@/modules/practice-tests/localise";
import type { PracticeTestTranslation } from "@/modules/practice-tests/types";

import { ReviewSheet } from "./review-sheet";
import { TranslationStateBadge } from "./sheet";

const welder = practiceTestBySlug("welder")!;
const telugu = findTranslation("welder", "te")!;

describe("ReviewSheet", () => {
  it("puts every question side by side with the right answer marked in both columns", () => {
    const code = reviewCode(welder, telugu);
    const html = renderToStaticMarkup(<ReviewSheet test={welder} translation={telugu} locale="te" code={code} />);
    expect(html.match(/data-testid="review-sheet-question"/g)).toHaveLength(welder.questions.length);
    expect(html.match(/Right answer/g)).toHaveLength(welder.questions.length * 2);
    expect(html).toContain(code);
    // The native language name in the English sheet is marked with its own language for screen readers.
    expect(html).toContain('Telugu (<span lang="te">తెలుగు</span>)');
    expect(html).toContain("Each question in English and Telugu, with the right answer marked");
    expect(html).toContain(telugu.questions["welder-7"]!.question);
    expect(html).toContain(welder.questions[6]!.question);
    // Translated cells say their language; the glossary terms of each question are listed.
    expect(html).toContain('lang="te"');
    expect(html).toContain("Kept in English letters:</span> ASME, AWS, 6G, 1G, 2G, 5G, 45");
  });

  it("flags questions that are not translated yet", () => {
    const partial: PracticeTestTranslation = { ...telugu, questions: Object.fromEntries(Object.entries(telugu.questions).filter(([id]) => id !== "welder-12")) };
    const html = renderToStaticMarkup(<ReviewSheet test={welder} translation={partial} locale="te" code={reviewCode(welder, partial)} />);
    expect(html).toContain("11 of 12 translated");
    expect(html).toContain("Not translated yet");
  });
});

describe("TranslationStateBadge", () => {
  it("names each state in words, with the check date when live", () => {
    expect(renderToStaticMarkup(<TranslationStateBadge status={practiceTranslationStatus(welder, "te")} />)).toContain("Not checked");
    const published = { ...telugu, review: { checkedOn: "2026-11-02", checkedBy: "Telugu-speaking welding instructor", code: reviewCode(welder, telugu) } };
    const live = renderToStaticMarkup(<TranslationStateBadge status={{ state: "published", translation: published, code: published.review.code }} />);
    expect(live).toContain("Live (checked 2 Nov 2026)");
    expect(renderToStaticMarkup(<TranslationStateBadge status={{ state: "stale", translation: published, code: "0000-0000" }} />)).toContain("Changed since check (not live)");
    expect(renderToStaticMarkup(<TranslationStateBadge status={{ state: "missing", translation: null, code: null }} />)).toContain("Not translated");
  });
});
