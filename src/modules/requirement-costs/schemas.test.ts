import { describe, expect, it } from "vitest";

import { profitReportFiltersSchema, requirementCostFormSchema, requirementInvoiceLinkSchema } from "./schemas";

const REQ = "33333333-3333-4333-8333-333333333333";
const FILE = "44444444-4444-4444-8444-444444444444";

const base = { requirementId: REQ, category: "advertising", amount: "2500", currency: "INR", spentOn: "2026-12-01", paidTo: "Facebook ads" };

describe("requirementCostFormSchema", () => {
  it("keeps the date as a string, upper-cases the currency and trims text", () => {
    const parsed = requirementCostFormSchema.parse({ ...base, currency: "inr", paidTo: "  Apollo Clinic  ", note: " Medical for 3 workers ", receiptFileId: FILE });
    expect(parsed).toEqual({ ...base, currency: "INR", paidTo: "Apollo Clinic", note: "Medical for 3 workers", receiptFileId: FILE });
  });

  it("turns a blank note and receipt into nothing", () => {
    const parsed = requirementCostFormSchema.parse({ ...base, note: "   ", receiptFileId: "" });
    expect(parsed.note).toBeUndefined();
    expect(parsed.receiptFileId).toBeUndefined();
  });

  it("refuses unknown categories, impossible dates, long payees and a missing requirement", () => {
    const issues = (input: Record<string, unknown>) => requirementCostFormSchema.safeParse(input).error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    expect(issues({ ...base, category: "bribes" })).toEqual(["category: Choose what the money was for"]);
    expect(issues({ ...base, spentOn: "2026-02-31" })).toEqual(["spentOn: Enter a valid date"]);
    expect(issues({ ...base, paidTo: "x".repeat(121) })).toEqual(["paidTo: Paid to is too long"]);
    expect(issues({ ...base, paidTo: "   " })).toEqual(["paidTo: Paid to is required"]);
    expect(issues({ ...base, requirementId: undefined })).toEqual(["requirementId: Choose the requirement"]);
    expect(issues({ ...base, amount: "-5" })).toEqual(["amount: Enter amount such as 1250.50"]);
    expect(requirementCostFormSchema.safeParse({ ...base, paidTo: "x".repeat(120) }).success).toBe(true);
  });
});

describe("requirementInvoiceLinkSchema", () => {
  it("asks for an invoice", () => {
    expect(requirementInvoiceLinkSchema.safeParse({ requirementId: REQ }).error?.issues[0]?.message).toBe("Choose an invoice");
  });
});

describe("profitReportFiltersSchema", () => {
  it("defaults to the requirement view and drops anything invalid", () => {
    expect(profitReportFiltersSchema.parse({})).toEqual({ view: "requirements" });
    expect(profitReportFiltersSchema.parse({ view: "everything", from: "2026-13-01", to: "yesterday", org: "not-a-uuid", category: "bribes", q: "   " })).toEqual({ view: "requirements" });
  });

  it("keeps valid filters, trims the search and swaps a reversed period", () => {
    expect(profitReportFiltersSchema.parse({ view: "costs", from: "2026-12-31", to: "2026-12-01", org: REQ, category: "travel", q: "  IndiGo " })).toEqual({
      view: "costs",
      from: "2026-12-01",
      to: "2026-12-31",
      org: REQ,
      category: "travel",
      q: "IndiGo",
    });
    expect(profitReportFiltersSchema.parse({ view: "employers", from: "2026-11-01" })).toEqual({ view: "employers", from: "2026-11-01" });
  });
});
