import { describe, expect, it } from "vitest";

import { BODY_MAX } from "./rules";
import {
  batchListFiltersSchema,
  bodyProblem,
  cleanCvFilters,
  createBatchSchema,
  fromSearchParams,
  markRecipientSchema,
  optOutCvSchema,
  optOutPhoneSchema,
  ownTemplateSchema,
  queueShowSchema,
  standardTemplateSchema,
  templateRouteSchema,
  whatsappFromSchema,
} from "./schemas";

const ID = "0b7c6f9e-3d7a-4f7b-9a1e-2f4c5d6e7f80";
const ID2 = "1c8d7a0f-4e8b-4a8c-8b2f-3a5d6e7f8091";

describe("sources", () => {
  it("reads ?from= search params", () => {
    expect(fromSearchParams({ from: `requirement:${ID}` })).toEqual({ kind: "requirement", id: ID });
    expect(fromSearchParams({ from: `shortlist:${ID}`, decision: "interview" })).toEqual({ kind: "shortlist", id: ID, decision: "interview" });
    expect(fromSearchParams({ from: `shortlist:${ID}`, decision: "reject" })).toEqual({ kind: "shortlist", id: ID });
    expect(fromSearchParams({ from: `slot:${ID}`, all: "1" })).toEqual({ kind: "slot", id: ID, all: true });
    expect(fromSearchParams({ from: "returning", country: "AE" })).toEqual({ kind: "returning", country: "AE" });
    expect(fromSearchParams({ from: "returning", country: "uae" })).toBeNull();
    expect(fromSearchParams({ from: "cv_filter", status: "received", q: "welder", page: "3" })).toEqual({ kind: "cv_filter", filters: { q: "welder", status: "received" } });
  });

  it("never turns the Applicants list into everyone", () => {
    expect(fromSearchParams({ from: "cv_filter" })).toBeNull();
    expect(fromSearchParams({ from: "cv_filter", status: "not-a-status" })).toBeNull();
    expect(whatsappFromSchema.safeParse({ kind: "cv_filter", filters: {} }).success).toBe(false);
  });

  it("refuses unknown kinds and bad ids", () => {
    expect(fromSearchParams({ from: `user:${ID}` })).toBeNull();
    expect(fromSearchParams({ from: "requirement:1" })).toBeNull();
    expect(fromSearchParams({})).toBeNull();
  });

  it("keeps only the Applicants list's own filters", () => {
    expect(cleanCvFilters({ q: ["welder", "x"], status: "received", page: "2", expiring: "1", country: "ae" })).toEqual({ q: "welder", status: "received", expiring: "1" });
  });
});

describe("createBatchSchema", () => {
  const base = { "from": { kind: "cv", id: ID }, "people": [`cv:${ID}`], "template": "job_alert", "language": "en", "title": "Job alert · CV-1" };

  it("collects the shared values the form sent", () => {
    const parsed = createBatchSchema.parse({ ...base, job: " Welder ", country: "UAE", note: "a\r\nb", venue: "" });
    expect(parsed.sharedValues).toEqual({ job: "Welder", country: "UAE", note: "a\nb" });
    expect(parsed.people).toEqual([`cv:${ID}`]);
    expect(parsed.template).toBe("job_alert");
  });

  it("lower-cases people keys and refuses duplicates, unknown keys and empty lists", () => {
    expect(createBatchSchema.parse({ ...base, people: [`cv:${ID.toUpperCase()}`, `booking:${ID2}`] }).people).toEqual([`cv:${ID}`, `booking:${ID2}`]);
    expect(createBatchSchema.safeParse({ ...base, people: [`cv:${ID}`, `cv:${ID.toUpperCase()}`] }).success).toBe(false);
    expect(createBatchSchema.safeParse({ ...base, people: [`user:${ID}`] }).success).toBe(false);
    expect(createBatchSchema.safeParse({ ...base, people: [] }).success).toBe(false);
  });

  it("checks the template, the language and the link", () => {
    expect(createBatchSchema.safeParse({ ...base, template: `own:${ID}` }).success).toBe(true);
    expect(createBatchSchema.safeParse({ ...base, template: "salary_offer" }).success).toBe(false);
    expect(createBatchSchema.safeParse({ ...base, language: "ta" }).success).toBe(false);
    expect(createBatchSchema.safeParse({ ...base, link: "javascript:alert(1)" }).success).toBe(false);
    expect(createBatchSchema.safeParse({ ...base, link: "not a link" }).success).toBe(false);
    expect(createBatchSchema.safeParse({ ...base, link: "https://venkatsai.example/jobs/1" }).success).toBe(true);
    expect(createBatchSchema.safeParse({ ...base, title: " " }).success).toBe(false);
  });
});

describe("templates", () => {
  it("explains what is wrong with a text", () => {
    expect(bodyProblem("Hello {name}")).toBeNull();
    expect(bodyProblem("Hello {name")).toMatch(/needs its/);
    expect(bodyProblem("Salary {salary}")).toMatch(/Unknown placeholder \{salary\}/);
    expect(bodyProblem("x".repeat(BODY_MAX + 1))).toMatch(/At most/);
  });

  it("needs English for our own templates and treats a blank translation as not offered", () => {
    const parsed = ownTemplateSchema.parse({ title: "Medical reminder", purpose: "update", bodyEn: "Hello {name}", bodyHi: " ", bodyTe: undefined });
    expect(parsed).toMatchObject({ bodyEn: "Hello {name}", bodyHi: null, bodyTe: null });
    expect(ownTemplateSchema.safeParse({ title: "A", purpose: "update", bodyEn: "" }).success).toBe(false);
    expect(ownTemplateSchema.safeParse({ title: "A", purpose: "update", bodyEn: "Hi {salary}" }).success).toBe(false);
    expect(ownTemplateSchema.safeParse({ title: "A", purpose: "promotion", bodyEn: "Hi" }).success).toBe(false);
  });

  it("lets a standard template go back to the standard wording per language", () => {
    expect(standardTemplateSchema.parse({ key: "job_alert", bodyEn: "", bodyHi: "नमस्ते {name}" })).toEqual({ key: "job_alert", bodyEn: null, bodyHi: "नमस्ते {name}", bodyTe: null });
    expect(standardTemplateSchema.safeParse({ key: "other", bodyEn: "Hi" }).success).toBe(false);
  });

  it("accepts a standard key or a uuid in the edit route", () => {
    expect(templateRouteSchema.safeParse("ticket_ready").success).toBe(true);
    expect(templateRouteSchema.safeParse(ID).success).toBe(true);
    expect(templateRouteSchema.safeParse(`own:${ID}`).success).toBe(false);
  });
});

describe("the queue", () => {
  const ref = { batchId: ID, recipientId: ID2 };

  it("needs a reason to skip and allows a scope only for STOP", () => {
    expect(markRecipientSchema.safeParse({ ...ref, status: "sent" }).success).toBe(true);
    expect(markRecipientSchema.safeParse({ ...ref, status: "skipped" }).success).toBe(false);
    expect(markRecipientSchema.safeParse({ ...ref, status: "sent", skipReason: "other" }).success).toBe(false);
    expect(markRecipientSchema.safeParse({ ...ref, status: "skipped", skipReason: "opted_out", optOutScope: "job_alerts" }).success).toBe(true);
    expect(markRecipientSchema.safeParse({ ...ref, status: "skipped", skipReason: "other", optOutScope: "all" }).success).toBe(false);
  });

  it("falls back on bad search params", () => {
    expect(queueShowSchema.parse("everything")).toBe("to_send");
    expect(queueShowSchema.parse("sent")).toBe("sent");
    expect(batchListFiltersSchema.parse({ tab: "x", q: "  ", page: "-1" })).toEqual({ tab: "open", q: "", page: 1 });
    expect(batchListFiltersSchema.parse({ tab: "closed", page: "3" })).toEqual({ tab: "closed", page: 3 });
  });
});

describe("opt-outs", () => {
  it("blocks a wrong number for everything", () => {
    expect(optOutCvSchema.parse({ cvSubmissionId: ID, scope: "job_alerts", reason: "wrong_number" })).toEqual({ cvSubmissionId: ID, scope: "all", reason: "wrong_number" });
    expect(optOutCvSchema.parse({ cvSubmissionId: ID, scope: "job_alerts", reason: "replied_stop" }).scope).toBe("job_alerts");
  });

  it("normalises the typed number", () => {
    const parsed = optOutPhoneSchema.safeParse({ phone: "+91 98765 43210", scope: "all", reason: "asked" });
    expect(parsed.success).toBe(true);
    expect(optOutPhoneSchema.safeParse({ phone: "12", scope: "all", reason: "asked" }).success).toBe(false);
  });
});
