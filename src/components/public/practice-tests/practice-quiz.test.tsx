import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/settings/feature-gate", () => ({ featureOn: vi.fn(async () => true) }));

import te from "@/i18n/messages/te/practice-tests.json";
import { PRACTICE_TESTS, practiceTestBySlug } from "@/modules/practice-tests/content";
import { practiceQuizLabels, practiceTranslator } from "@/modules/practice-tests/i18n";
import { findTranslation, localisePracticeTest } from "@/modules/practice-tests/localise";

import { PracticeQuiz } from "./practice-quiz";

const [quiz] = PRACTICE_TESTS;
const english = practiceQuizLabels(practiceTranslator("en"), { title: quiz.title, shareUrl: "https://example.test/practice-tests/site-safety" });

describe("PracticeQuiz", () => {
  it("shows every question as a labelled group of four radio buttons that must be answered", () => {
    const html = renderToStaticMarkup(<PracticeQuiz slug={quiz.slug} title={quiz.title} questions={quiz.questions} locale="en" labels={english} />);
    const count = quiz.questions.length;
    expect(html).toContain(`aria-label="${quiz.title}"`);
    expect(html.match(/<fieldset>/g)).toHaveLength(count);
    expect(html.match(/<legend /g)).toHaveLength(count);
    expect(html.match(/type="radio"/g)).toHaveLength(count * 4);
    expect(html.match(/required=""/g)).toHaveLength(count * 4);
    expect(html).toContain(`0 of ${count} answered`);
    expect(html).toContain(">Questions</h2>");
    expect(html).toContain("Check my answers");
  });

  it("keeps the answers, explanations and share link hidden until the answers are checked", () => {
    const html = renderToStaticMarkup(<PracticeQuiz slug={quiz.slug} title={quiz.title} questions={quiz.questions} locale="en" labels={english} />);
    expect(html).not.toContain("Right answer:");
    expect(html).not.toContain("wa.me");
    expect(html).not.toContain('data-testid="practice-result"');
  });

  it("speaks the page language when given translated questions and labels", () => {
    const base = practiceTestBySlug("welder");
    const translation = findTranslation("welder", "te");
    if (!base || !translation) throw new Error("the welder test and its Telugu translation are needed");
    const telugu = localisePracticeTest(base, translation);
    const labels = practiceQuizLabels(practiceTranslator("te"), { title: telugu.title, shareUrl: "https://example.test/practice-tests/welder?lang=te" });
    const html = renderToStaticMarkup(<PracticeQuiz slug={telugu.slug} title={telugu.title} questions={telugu.questions} locale="te" labels={labels} />);

    expect(html).toContain(`aria-label="${telugu.title}"`);
    expect(html).toContain(te["quiz.progress"].replace("{answered}", "0").replace("{total}", String(telugu.questions.length)));
    expect(html).toContain(te["quiz.submit"]);
    expect(html).toContain(telugu.questions[0]!.question);
    // The ids and the answer key stay the English test's.
    expect(html).toContain(`name="answer-${base.questions[0]!.id}"`);
    for (const englishText of ["answered", ">Questions<", "Check my answers", base.questions[0]!.question]) expect(html).not.toContain(englishText);
  });
});
