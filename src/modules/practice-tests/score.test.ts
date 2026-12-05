import { describe, expect, it } from "vitest";

import { PRACTICE_TESTS } from "./content";
import { practiceShareText, scoreBand, scorePracticeTest, type PracticeAnswers } from "./score";
import type { PracticeQuestion } from "./types";

const QUESTIONS = Array.from({ length: 12 }, (_, i) => ({
  id: `q${i + 1}`,
  options: ["a", "b", "c", "d"] as const,
  correctIndex: (i % 4) as PracticeQuestion["correctIndex"],
}));

/** The first `right` questions answered correctly, the rest with a wrong option. */
function answersWith(right: number): PracticeAnswers {
  return Object.fromEntries(QUESTIONS.map((q, i) => [q.id, i < right ? q.correctIndex : (q.correctIndex + 1) % 4]));
}

describe("scorePracticeTest", () => {
  it("gives full marks when every answer is right", () => {
    const score = scorePracticeTest(QUESTIONS, answersWith(12));
    expect(score).toMatchObject({ correct: 12, total: 12, percent: 100, band: "80-100" });
    expect(score.results.every((r) => r.correct)).toBe(true);
  });

  it("marks each question in order with the chosen option", () => {
    const score = scorePracticeTest(QUESTIONS, answersWith(9));
    expect(score).toMatchObject({ correct: 9, total: 12, percent: 75, band: "50-79" });
    expect(score.results.map((r) => r.id)).toEqual(QUESTIONS.map((q) => q.id));
    expect(score.results[0]).toEqual({ id: "q1", chosenIndex: 0, correct: true });
    expect(score.results[11]).toEqual({ id: "q12", chosenIndex: 0, correct: false });
  });

  it("counts unanswered questions as wrong", () => {
    const score = scorePracticeTest(QUESTIONS, { q1: 0, q2: 1 });
    expect(score).toMatchObject({ correct: 2, total: 12, percent: 17, band: "0-49" });
    expect(score.results[2]).toEqual({ id: "q3", chosenIndex: null, correct: false });
  });

  it("ignores answers that are not a valid option or belong to no question", () => {
    const answers: PracticeAnswers = { q1: 7, q2: -1, q3: 2.5, q4: Number.NaN, other: 0 };
    const score = scorePracticeTest(QUESTIONS, answers);
    expect(score.correct).toBe(0);
    expect(score.results.slice(0, 4).map((r) => r.chosenIndex)).toEqual([null, null, null, null]);
  });

  it("handles a test without questions", () => {
    expect(scorePracticeTest([], {})).toEqual({ correct: 0, total: 0, percent: 0, band: "0-49", results: [] });
  });

  it("accepts each test's own answer key as full marks", () => {
    for (const test of PRACTICE_TESTS) {
      const key = Object.fromEntries(test.questions.map((q) => [q.id, q.correctIndex]));
      const score = scorePracticeTest(test.questions, key);
      expect(score.correct, test.slug).toBe(test.questions.length);
      expect(score.band, test.slug).toBe("80-100");
    }
  });
});

describe("scoreBand", () => {
  it("puts scores into three bands by share of right answers", () => {
    expect(scoreBand(12, 12)).toBe("80-100");
    expect(scoreBand(10, 12)).toBe("80-100");
    expect(scoreBand(9, 12)).toBe("50-79");
    expect(scoreBand(6, 12)).toBe("50-79");
    expect(scoreBand(5, 12)).toBe("0-49");
    expect(scoreBand(0, 12)).toBe("0-49");
    expect(scoreBand(0, 0)).toBe("0-49");
  });
});

describe("practiceShareText", () => {
  it("fills in the score, leaving the text the server prepared as it is", () => {
    const template = "I scored {correct}/{total} on the Welder practice test at Venkat Sai Global.\nTry it free: https://example.test/practice-tests/welder";
    expect(practiceShareText(template, { correct: 9, total: 12 })).toBe("I scored 9/12 on the Welder practice test at Venkat Sai Global.\nTry it free: https://example.test/practice-tests/welder");
  });

  it("fills every occurrence and leaves other placeholders alone", () => {
    expect(practiceShareText("{correct} {correct}/{total} {title}", { correct: 0, total: 12 })).toBe("0 0/12 {title}");
  });
});
