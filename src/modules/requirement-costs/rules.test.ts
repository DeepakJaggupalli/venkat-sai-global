import { describe, expect, it } from "vitest";

import { checkSpentOn, invoiceLinkProblem, parseCostAmount, requirementEmployerId, type LinkableInvoice } from "./rules";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";

describe("parseCostAmount", () => {
  it("parses exact minor units with the currency's decimals", () => {
    expect(parseCostAmount("1,250.50", 2)).toEqual({ ok: true, minor: 125050 });
    expect(parseCostAmount("12.345", 3)).toEqual({ ok: true, minor: 12345 });
    expect(parseCostAmount("1500", 0)).toEqual({ ok: true, minor: 1500 });
  });

  it("refuses extra decimals, zero and text", () => {
    expect(parseCostAmount("12.345", 2)).toEqual({ ok: false, error: "Use at most 2 decimal places for this currency" });
    expect(parseCostAmount("0", 2)).toEqual({ ok: false, error: "Enter an amount above zero" });
    expect(parseCostAmount("0.00", 2)).toEqual({ ok: false, error: "Enter an amount above zero" });
    expect(parseCostAmount("abc", 2)).toEqual({ ok: false, error: "Enter an amount such as 1250.50" });
    expect(parseCostAmount("10000000000000", 2)).toEqual({ ok: false, error: "Amount is too large" });
  });
});

describe("checkSpentOn", () => {
  it("accepts today and tomorrow (time-zone slack), refuses later days and typos before 2000", () => {
    expect(checkSpentOn("2026-12-04", "2026-12-04")).toBeNull();
    expect(checkSpentOn("2026-12-05", "2026-12-04")).toBeNull();
    expect(checkSpentOn("2026-12-06", "2026-12-04")).toBe("The date paid cannot be in the future");
    expect(checkSpentOn("2027-01-01", "2026-12-31")).toBeNull();
    expect(checkSpentOn("2000-01-01", "2026-12-04")).toBeNull();
    expect(checkSpentOn("1999-12-31", "2026-12-04")).toBe("Enter a date from 2000 onwards");
  });
});

describe("invoiceLinkProblem", () => {
  const invoice = (over: Partial<LinkableInvoice> = {}): LinkableInvoice => ({ documentType: "invoice", status: "issued", organizationId: ORG_A, organizationType: "employer", ...over });
  const own = { organizationId: ORG_A };
  const publicForm = { organizationId: null };

  it("accepts an issued, paid or overdue invoice to the requirement's employer", () => {
    expect(invoiceLinkProblem(invoice(), own, [])).toBeNull();
    expect(invoiceLinkProblem(invoice({ status: "paid" }), own, [ORG_A])).toBeNull();
    expect(invoiceLinkProblem(invoice({ status: "overdue" }), own, [])).toBeNull();
  });

  it("gives its own reason for every refusal", () => {
    const reasons = [
      invoiceLinkProblem(invoice({ documentType: "credit_note" }), own, []),
      invoiceLinkProblem(invoice({ status: "draft" }), own, []),
      invoiceLinkProblem(invoice({ status: "void" }), own, []),
      invoiceLinkProblem(invoice({ organizationId: null, organizationType: null }), own, []),
      invoiceLinkProblem(invoice({ organizationType: "recruitment_partner" }), own, []),
      invoiceLinkProblem(invoice({ organizationId: ORG_B }), own, []),
      invoiceLinkProblem(invoice({ organizationId: ORG_B }), publicForm, [ORG_A]),
    ];
    expect(reasons.every((r) => typeof r === "string" && r.length > 10)).toBe(true);
    expect(new Set(reasons).size).toBe(reasons.length);
    expect(reasons[0]).toMatch(/Credit notes count with their invoice/);
    expect(reasons[1]).toMatch(/Issue the invoice/);
  });

  it("lets a public-form request take any employer first, then holds it to that employer", () => {
    expect(invoiceLinkProblem(invoice({ organizationId: ORG_B }), publicForm, [])).toBeNull();
    expect(invoiceLinkProblem(invoice({ organizationId: ORG_A }), publicForm, [ORG_A])).toBeNull();
    expect(invoiceLinkProblem(invoice({ organizationId: ORG_B }), publicForm, [ORG_A])).toMatch(/one employer only/);
  });
});

describe("requirementEmployerId", () => {
  it("prefers the requirement's own organisation, then the first counted invoice's, else null", () => {
    expect(requirementEmployerId(ORG_A, [ORG_B])).toBe(ORG_A);
    expect(requirementEmployerId(null, [null, ORG_B, ORG_A])).toBe(ORG_B);
    expect(requirementEmployerId(null, [])).toBeNull();
  });
});
