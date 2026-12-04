import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { formDataToObject } from "@/lib/actions";

import { contractAnswerFields, optionalMultilineText, portalContractAnswerSchema, resolveContractCheckSchema, staffContractAnswerSchema } from "./schemas";

const fd = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return formDataToObject(data);
};

describe("contract check schemas", () => {
  const composed = z.object({ code: z.string(), ...contractAnswerFields });

  it("accepts each answer, or none (the question is not always shown)", () => {
    for (const answer of ["yes", "no", "not_sure"]) expect(composed.parse(fd({ code: "X", contractMatch: answer })).contractMatch).toBe(answer);
    const none = composed.parse(fd({ code: "X" }));
    expect(none.contractMatch).toBeUndefined();
    expect(none.contractComment).toBeUndefined();
    expect(composed.safeParse(fd({ code: "X", contractMatch: "maybe" })).success).toBe(false);
  });

  it("trims the comment, drops a blank one and caps it at 1000 characters", () => {
    expect(composed.parse(fd({ code: "X", contractMatch: "no", contractComment: "  Lower salary  " })).contractComment).toBe("Lower salary");
    expect(composed.parse(fd({ code: "X", contractMatch: "no", contractComment: "   " })).contractComment).toBeUndefined();
    expect(composed.safeParse(fd({ code: "X", contractMatch: "no", contractComment: "a".repeat(1000) })).success).toBe(true);
    expect(composed.safeParse(fd({ code: "X", contractMatch: "no", contractComment: "a".repeat(1001) })).success).toBe(false);
  });

  it("counts a line break as one character, as the textarea's maxLength does (browsers send CRLF)", () => {
    const lines = Array.from({ length: 10 }, () => "a".repeat(99));
    const sent = lines.join("\r\n"); // 990 letters + 9 breaks: 999 characters in the box, 1008 on the wire
    const parsed = composed.parse(fd({ code: "X", contractMatch: "no", contractComment: sent })).contractComment;
    expect(parsed).toBe(lines.join("\n"));
    expect(parsed).toHaveLength(999);
    expect(composed.parse(fd({ code: "X", contractMatch: "no", contractComment: "Lower\rsalary" })).contractComment).toBe("Lower\nsalary");
    const id = randomUUID();
    expect(portalContractAnswerSchema.parse(fd({ cvSubmissionId: id, contractMatch: "no", contractComment: sent })).contractComment).toBe(lines.join("\n"));
    expect(staffContractAnswerSchema.parse(fd({ cvSubmissionId: id, answer: "no", comment: sent })).comment).toBe(lines.join("\n"));
    expect(resolveContractCheckSchema.parse(fd({ id, outcome: "fixed", note: sent })).note).toBe(lines.join("\n"));
    expect(optionalMultilineText(5).safeParse("ab\r\ncd").success).toBe(true);
    expect(optionalMultilineText(5).safeParse("ab\r\ncde").success).toBe(false);
  });

  it("needs an answer and a CV id on the People Portal", () => {
    const id = randomUUID();
    expect(portalContractAnswerSchema.safeParse(fd({ cvSubmissionId: id, contractMatch: "yes" })).success).toBe(true);
    expect(portalContractAnswerSchema.safeParse(fd({ cvSubmissionId: id })).success).toBe(false);
    expect(portalContractAnswerSchema.safeParse(fd({ cvSubmissionId: "not-a-uuid", contractMatch: "yes" })).success).toBe(false);
  });

  it("needs an answer from staff, with an optional comment", () => {
    const id = randomUUID();
    expect(staffContractAnswerSchema.parse(fd({ cvSubmissionId: id, answer: "not_sure" })).comment).toBeUndefined();
    expect(staffContractAnswerSchema.safeParse(fd({ cvSubmissionId: id, answer: "maybe" })).success).toBe(false);
  });

  it("needs an outcome and a note of 1 to 1000 characters to resolve", () => {
    const id = randomUUID();
    expect(resolveContractCheckSchema.safeParse(fd({ id, outcome: "fixed", note: "Salary corrected" })).success).toBe(true);
    expect(resolveContractCheckSchema.safeParse(fd({ id, outcome: "fixed" })).success).toBe(false);
    expect(resolveContractCheckSchema.safeParse(fd({ id, outcome: "closed", note: "x" })).success).toBe(false);
    expect(resolveContractCheckSchema.safeParse(fd({ id, outcome: "not_fixed", note: "a".repeat(1001) })).success).toBe(false);
  });
});
