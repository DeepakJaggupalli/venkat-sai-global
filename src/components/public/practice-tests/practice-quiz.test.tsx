import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PRACTICE_TESTS } from "@/modules/practice-tests/content";

import { PracticeQuiz } from "./practice-quiz";

const [quiz] = PRACTICE_TESTS;

describe("PracticeQuiz", () => {
  it("shows every question as a labelled group of four radio buttons that must be answered", () => {
    const html = renderToStaticMarkup(<PracticeQuiz slug={quiz.slug} title={quiz.title} questions={quiz.questions} shareUrl="https://example.test/practice-tests/site-safety" />);
    const count = quiz.questions.length;
    expect(html).toContain(`aria-label="${quiz.title}"`);
    expect(html.match(/<fieldset>/g)).toHaveLength(count);
    expect(html.match(/<legend /g)).toHaveLength(count);
    expect(html.match(/type="radio"/g)).toHaveLength(count * 4);
    expect(html.match(/required=""/g)).toHaveLength(count * 4);
    expect(html).toContain(`0 of ${count} answered`);
  });

  it("keeps the answers, explanations and share link hidden until the answers are checked", () => {
    const html = renderToStaticMarkup(<PracticeQuiz slug={quiz.slug} title={quiz.title} questions={quiz.questions} shareUrl="https://example.test/practice-tests/site-safety" />);
    expect(html).not.toContain("Right answer:");
    expect(html).not.toContain("wa.me");
    expect(html).not.toContain('data-testid="practice-result"');
  });
});
