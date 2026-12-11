import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { formDataToObject } from "@/lib/actions";

import { linkSalaryAnswerSchema, portalSalaryAnswerSchema, resolveSalaryCheckSchema, salaryListQuerySchema, staffSalaryAnswerSchema } from "./schemas";

const fd = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return formDataToObject(data);
};

describe("linkSalaryAnswerSchema", () => {
  const valid = { code: "ABCDEF123456", month: "2026-11", salaryAnswer: "late" };

  it("turns the posted month into the column value", () => {
    expect(linkSalaryAnswerSchema.parse(fd(valid))).toEqual({ code: "ABCDEF123456", month: "2026-11-01", salaryAnswer: "late", salaryComment: undefined, lang: undefined });
  });

  it("rejects a bad code, month or answer", () => {
    expect(linkSalaryAnswerSchema.safeParse(fd({ ...valid, code: "abcdef123456" })).success).toBe(false);
    expect(linkSalaryAnswerSchema.safeParse(fd({ ...valid, code: "ABCDEF12345" })).success).toBe(false);
    for (const month of ["2026-13", "2026-11-01", "", "1999-12"]) expect(linkSalaryAnswerSchema.safeParse(fd({ ...valid, month })).success, month).toBe(false);
    expect(linkSalaryAnswerSchema.safeParse(fd({ ...valid, salaryAnswer: "maybe" })).success).toBe(false);
    expect(linkSalaryAnswerSchema.safeParse(fd({ code: valid.code, month: valid.month })).success).toBe(false);
  });

  it("keeps a known language and ignores an unknown one", () => {
    expect(linkSalaryAnswerSchema.parse(fd({ ...valid, lang: "te" })).lang).toBe("te");
    expect(linkSalaryAnswerSchema.parse(fd({ ...valid, lang: "xx" })).lang).toBeUndefined();
  });

  it("trims the note, drops a blank one and caps it at 500 characters as the textarea counts them", () => {
    expect(linkSalaryAnswerSchema.parse(fd({ ...valid, salaryComment: "  Two weeks late  " })).salaryComment).toBe("Two weeks late");
    expect(linkSalaryAnswerSchema.parse(fd({ ...valid, salaryComment: "   " })).salaryComment).toBeUndefined();
    expect(linkSalaryAnswerSchema.safeParse(fd({ ...valid, salaryComment: "a".repeat(500) })).success).toBe(true);
    expect(linkSalaryAnswerSchema.safeParse(fd({ ...valid, salaryComment: "a".repeat(501) })).success).toBe(false);
    const lines = Array.from({ length: 5 }, () => "a".repeat(99));
    expect(linkSalaryAnswerSchema.parse(fd({ ...valid, salaryComment: lines.join("\r\n") })).salaryComment).toHaveLength(499);
  });
});

describe("portalSalaryAnswerSchema", () => {
  it("needs a CV id, a month and an answer", () => {
    const id = randomUUID();
    expect(portalSalaryAnswerSchema.parse(fd({ cvSubmissionId: id, month: "2026-11", salaryAnswer: "on_time" }))).toMatchObject({ cvSubmissionId: id, month: "2026-11-01", salaryAnswer: "on_time" });
    expect(portalSalaryAnswerSchema.safeParse(fd({ cvSubmissionId: "x", month: "2026-11", salaryAnswer: "on_time" })).success).toBe(false);
    expect(portalSalaryAnswerSchema.safeParse(fd({ cvSubmissionId: id, salaryAnswer: "on_time" })).success).toBe(false);
  });
});

describe("staff schemas", () => {
  it("records what the worker said", () => {
    const id = randomUUID();
    expect(staffSalaryAnswerSchema.parse(fd({ id, answer: "not_paid", comment: "Said on the phone" }))).toEqual({ id, answer: "not_paid", comment: "Said on the phone" });
    expect(staffSalaryAnswerSchema.parse(fd({ id, answer: "on_time" })).comment).toBeUndefined();
    expect(staffSalaryAnswerSchema.safeParse(fd({ id, answer: "unknown" })).success).toBe(false);
  });

  it("needs an outcome and a note of at most 1000 characters to resolve", () => {
    const id = randomUUID();
    expect(resolveSalaryCheckSchema.parse(fd({ id, outcome: "paid", note: "Employer paid on 3 Dec\r\nWorker confirmed" }))).toEqual({ id, outcome: "paid", note: "Employer paid on 3 Dec\nWorker confirmed" });
    expect(resolveSalaryCheckSchema.safeParse(fd({ id, outcome: "paid", note: "" })).success).toBe(false);
    expect(resolveSalaryCheckSchema.safeParse(fd({ id, outcome: "maybe", note: "x" })).success).toBe(false);
    expect(resolveSalaryCheckSchema.safeParse(fd({ id, outcome: "worker_declined", note: "a".repeat(1000) })).success).toBe(true);
    expect(resolveSalaryCheckSchema.safeParse(fd({ id, outcome: "worker_declined", note: "a".repeat(1001) })).success).toBe(false);
  });
});

describe("salaryListQuerySchema", () => {
  it("keeps a known tab and employer id and drops anything else", () => {
    const org = randomUUID();
    expect(salaryListQuerySchema.parse({ show: "employers", org })).toEqual({ show: "employers", org });
    expect(salaryListQuerySchema.parse({ show: "all", org: "nope" })).toEqual({ show: undefined, org: undefined });
    expect(salaryListQuerySchema.parse({ show: ["problems", "send"] })).toEqual({ show: undefined, org: undefined });
    expect(salaryListQuerySchema.parse({})).toEqual({});
  });
});
