import { describe, expect, it } from "vitest";

import {
  costTotalsByCurrency,
  formatMarginPercent,
  marginBasisPoints,
  profitByCurrency,
  revenueByCurrency,
  totalsByCurrency,
  type ProfitDocument,
  type ProfitRow,
} from "./profit";

const doc = (over: Partial<ProfitDocument> = {}): ProfitDocument => ({
  documentType: "invoice",
  status: "issued",
  currency: "AED",
  subtotalMinor: 450_000,
  discountMinor: 0,
  totalMinor: 472_500,
  amountPaidMinor: 0,
  amountRefundedMinor: 0,
  ...over,
});

describe("revenueByCurrency", () => {
  it("counts invoices before tax and subtracts credit notes, per currency", () => {
    const rows = revenueByCurrency([
      doc({ subtotalMinor: 500_000, discountMinor: 50_000 }),
      doc({ documentType: "credit_note", subtotalMinor: 50_000, totalMinor: 52_500 }),
      doc({ currency: "INR", subtotalMinor: 1_000_000, totalMinor: 1_180_000 }),
    ]);
    expect(rows).toEqual([
      { currency: "AED", revenueMinor: 400_000, collectedMinor: 0, toCollectMinor: 472_500 },
      { currency: "INR", revenueMinor: 1_000_000, collectedMinor: 0, toCollectMinor: 1_180_000 },
    ]);
  });

  it("ignores drafts and void documents", () => {
    expect(revenueByCurrency([doc({ status: "draft" }), doc({ status: "void" })])).toEqual([]);
  });

  it("collects paid minus refunded, and only open invoices are still to collect (never negative)", () => {
    const rows = revenueByCurrency([
      doc({ status: "paid", amountPaidMinor: 472_500, amountRefundedMinor: 10_000 }),
      doc({ status: "partially_paid", amountPaidMinor: 400_000 }),
      doc({ status: "overdue", amountPaidMinor: 500_000 }),
      doc({ status: "refunded", amountPaidMinor: 472_500, amountRefundedMinor: 472_500 }),
      doc({ documentType: "credit_note", status: "issued", subtotalMinor: 0, totalMinor: 0, amountPaidMinor: 99 }),
    ]);
    expect(rows[0]!.collectedMinor).toBe(462_500 + 400_000 + 500_000 + 0);
    expect(rows[0]!.toCollectMinor).toBe(72_500 + 0);
  });
});

describe("profitByCurrency", () => {
  it("gives one row per currency for costs only, revenue only and both, never adding across currencies", () => {
    const rows = profitByCurrency(
      [
        { currency: "INR", amountMinor: 250_000 },
        { currency: "INR", amountMinor: 100_000 },
        { currency: "USD", amountMinor: 5_000 },
      ],
      [
        { currency: "AED", revenueMinor: 400_000, collectedMinor: 0, toCollectMinor: 0 },
        { currency: "USD", revenueMinor: 20_000, collectedMinor: 20_000, toCollectMinor: 0 },
      ],
    );
    expect(rows.map((r) => r.currency)).toEqual(["AED", "INR", "USD"]);
    expect(rows[0]).toMatchObject({ revenueMinor: 400_000, costsMinor: 0, profitMinor: 400_000, marginBasisPoints: 10_000 });
    expect(rows[1]).toMatchObject({ revenueMinor: 0, costsMinor: 350_000, profitMinor: -350_000, marginBasisPoints: null });
    expect(rows[2]).toMatchObject({ revenueMinor: 20_000, costsMinor: 5_000, profitMinor: 15_000, marginBasisPoints: 7_500, collectedMinor: 20_000 });
  });

  it("is empty when nothing was recorded", () => {
    expect(profitByCurrency([], [])).toEqual([]);
  });
});

describe("marginBasisPoints", () => {
  it("divides profit by revenue, rounding half away from zero", () => {
    expect(marginBasisPoints(7_500, 10_000)).toBe(7_500);
    expect(marginBasisPoints(1, 3)).toBe(3_333);
    expect(marginBasisPoints(2, 3)).toBe(6_667);
    expect(marginBasisPoints(-1, 3)).toBe(-3_333);
    expect(marginBasisPoints(-5_000, 10_000)).toBe(-5_000);
  });

  it("has no margin without revenue", () => {
    expect(marginBasisPoints(-2_500, 0)).toBeNull();
    expect(marginBasisPoints(-2_500, -500)).toBeNull();
  });
});

describe("totals", () => {
  const row = (currency: string, revenueMinor: number, costsMinor: number): ProfitRow => ({
    currency,
    revenueMinor,
    costsMinor,
    profitMinor: revenueMinor - costsMinor,
    marginBasisPoints: null,
    collectedMinor: 1,
    toCollectMinor: 2,
  });

  it("sums report rows per currency only, sorted by code, and recomputes the margin", () => {
    expect(totalsByCurrency([row("USD", 100, 50), row("AED", 1_000, 0), row("USD", 100, 0)])).toEqual([
      { currency: "AED", revenueMinor: 1_000, costsMinor: 0, profitMinor: 1_000, marginBasisPoints: 10_000, collectedMinor: 1, toCollectMinor: 2 },
      { currency: "USD", revenueMinor: 200, costsMinor: 50, profitMinor: 150, marginBasisPoints: 7_500, collectedMinor: 2, toCollectMinor: 4 },
    ]);
  });

  it("sums costs per currency", () => {
    expect(costTotalsByCurrency([{ currency: "INR", amountMinor: 5 }, { currency: "AED", amountMinor: 1 }, { currency: "INR", amountMinor: 7 }])).toEqual([
      { currency: "AED", amountMinor: 1 },
      { currency: "INR", amountMinor: 12 },
    ]);
  });
});

describe("formatMarginPercent", () => {
  it("writes one decimal with integer rounding, or nothing", () => {
    expect(formatMarginPercent(7_500)).toBe("75.0");
    expect(formatMarginPercent(3_333)).toBe("33.3");
    expect(formatMarginPercent(3_335)).toBe("33.4");
    expect(formatMarginPercent(-1_250)).toBe("-12.5");
    expect(formatMarginPercent(-4)).toBe("0.0");
    expect(formatMarginPercent(null)).toBe("");
  });
});
