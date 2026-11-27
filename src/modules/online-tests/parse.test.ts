import { describe, expect, it } from "vitest";

import { parseQuestions } from "./parse";

describe("pasted questions", () => {
  it("reads numbered questions with lettered options and one * answer", () => {
    const { questions, errors } = parseQuestions("1. What does SMAW stand for?\na) Shielded metal arc welding *\nb) Submerged metal arc welding\n\nQ2) Pipe fixed at 45 degrees?\n(a) 2G\n(b) *6G\nc. 5G");
    expect(errors).toEqual([]);
    expect(questions).toEqual([
      { question: "What does SMAW stand for?", options: ["Shielded metal arc welding", "Submerged metal arc welding"], correctIndex: 0 },
      { question: "Pipe fixed at 45 degrees?", options: ["2G", "6G", "5G"], correctIndex: 1 },
    ]);
  });

  it("reports questions without exactly one right answer or with too few options", () => {
    const { questions, errors } = parseQuestions("No answer?\na) x\nb) y\n\nTwo answers?\na) x *\nb) y *\n\nOne option?\na) x *");
    expect(questions).toHaveLength(0);
    expect(errors).toHaveLength(3);
  });
});
