import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { SalaryQuestionLabels } from "./labels";
import { SalaryQuestion } from "./salary-question";

const labels: SalaryQuestionLabels = {
  question: "Did you receive your full salary for November 2026 on time?",
  hint: "If it came late and was also less, choose I was paid less.",
  answers: { on_time: "Yes, full salary on time", late: "Yes, but it came late", not_paid: "No, not paid yet", paid_less: "I was paid less" },
  comment: "Anything you want to tell us? (optional)",
  commentHint: "Please do not write amounts, bank or card details.",
  private: "Only the Venkat Sai team sees your answer.",
};

describe("SalaryQuestion", () => {
  it("renders an accessible question with four required radios and a described comment box", () => {
    const html = renderToStaticMarkup(<SalaryQuestion labels={labels} idPrefix="q" />);
    expect(html).toContain(`<legend class="px-1 font-semibold text-foreground">${labels.question}</legend>`);
    expect(html).toMatch(/<fieldset aria-describedby="q-hint"/);
    expect(html).toContain(`id="q-hint"`);
    for (const [value, text] of Object.entries(labels.answers)) {
      const input = html.match(new RegExp(`<label[^>]*>(<input [^>]*value="${value}"[^>]*/>)${text}</label>`))?.[1];
      expect(input, value).toMatch(/type="radio"/);
      expect(input, value).toMatch(/name="salaryAnswer"/);
      expect(input, value).toMatch(/required=""/);
    }
    expect(html).toContain(`<label for="q-comment"`);
    expect(html).toContain(`id="q-comment-hint"`);
    expect(html).toMatch(/<textarea id="q-comment" name="salaryComment" rows="2" maxLength="500" aria-describedby="q-comment-hint"/);
    expect(html).toContain(labels.private);
    expect(html).toContain(`data-testid="salary-question"`);
  });

  it("uses the default id prefix", () => {
    const html = renderToStaticMarkup(<SalaryQuestion labels={labels} />);
    expect(html).toContain(`aria-describedby="salary-hint"`);
    expect(html).toContain(`id="salary-comment"`);
  });
});
