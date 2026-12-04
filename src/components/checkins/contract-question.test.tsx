import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ContractQuestion } from "./contract-question";
import { localisedFailure, type CheckinErrorLabels, type ContractQuestionLabels } from "./labels";

const labels: ContractQuestionLabels = {
  question: "Is your job and pay the same as your contract?",
  hint: "Your contract is the paper you signed.",
  yes: "Yes, the same",
  no: "No, it is different",
  notSure: "Not sure",
  comment: "If something is different, what is it? (optional)",
  commentPlaceholder: "For example: lower salary",
  private: "Only the Venkat Sai team sees your answer.",
};

describe("ContractQuestion", () => {
  it("renders an accessible question with three radios and a labelled comment", () => {
    const html = renderToStaticMarkup(<ContractQuestion labels={labels} required idPrefix="q" />);
    expect(html).toContain(`<legend class="px-1 font-semibold text-foreground">${labels.question}</legend>`);
    expect(html).toMatch(/<fieldset aria-describedby="q-hint"/);
    expect(html).toContain(`id="q-hint"`);
    for (const [value, text] of [
      ["yes", labels.yes],
      ["no", labels.no],
      ["not_sure", labels.notSure],
    ]) {
      const input = html.match(new RegExp(`<label[^>]*>(<input [^>]*value="${value}"[^>]*/>)${text}</label>`))?.[1];
      expect(input, value).toMatch(/type="radio"/);
      expect(input, value).toMatch(/name="contractMatch"/);
      expect(input, value).toMatch(/required=""/);
    }
    expect(html).toContain(`<label for="q-comment"`);
    expect(html).toMatch(/<textarea id="q-comment" name="contractComment" rows="2" maxLength="1000"/);
    expect(html).toContain(labels.private);
    expect(html).toContain(`data-testid="contract-question"`);
  });

  it("is optional unless required", () => {
    const html = renderToStaticMarkup(<ContractQuestion labels={labels} />);
    expect(html).not.toContain("required");
    expect(html).toContain(`aria-describedby="contract-hint"`);
  });
});

describe("localisedFailure", () => {
  const errors: CheckinErrorLabels = { rate_limited: "RL", not_found: "NF", feature_off: "OFF", generic: "GEN" };

  it("swaps the server message for the worker's language and drops field errors", () => {
    expect(localisedFailure(null, errors)).toBeNull();
    expect(localisedFailure({ ok: true }, errors)).toEqual({ ok: true });
    expect(localisedFailure({ ok: false, error: "Too many tries.", code: "rate_limited" }, errors)).toEqual({ ok: false, error: "RL", code: "rate_limited" });
    expect(localisedFailure({ ok: false, error: "x", code: "not_found" }, errors)).toMatchObject({ error: "NF" });
    expect(localisedFailure({ ok: false, error: "x", code: "feature_off" }, errors)).toMatchObject({ error: "OFF" });
    expect(localisedFailure({ ok: false, error: "Please correct the highlighted fields.", fieldErrors: { contractMatch: ["Choose an answer"] } }, errors)).toEqual({ ok: false, error: "GEN", code: undefined });
  });
});
