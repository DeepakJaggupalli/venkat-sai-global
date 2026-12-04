import { describe, expect, it } from "vitest";

import { costLinesCsv, cutNote, employerProfitCsv, requirementProfitCsv } from "./csv";
import { toProfitRow } from "./profit";
import type { CostLine, EmployerProfitRow, RequirementProfitRow } from "./types";

const lines = (csv: string) => csv.split("\r\n");

const money = (currency: string, revenueMinor: number, costsMinor: number) => toProfitRow({ currency, revenueMinor, costsMinor, collectedMinor: revenueMinor, toCollectMinor: 0 });

describe("requirementProfitCsv", () => {
  const rows: RequirementProfitRow[] = [
    { ...money("INR", 0, 250_000), requirementId: "r1", code: "VSG-REQ-000045", title: "Welders for Dubai", status: "sourcing", organizationId: "o1", employerName: "Gulf Builders" },
    { ...money("KWD", 1_000_000, 250_000), requirementId: "r1", code: "VSG-REQ-000045", title: "Welders for Dubai", status: "sourcing", organizationId: "o1", employerName: "Gulf Builders" },
    { ...money("AED", 450_000, 0), requirementId: null, code: null, title: null, status: null, organizationId: null, employerName: null },
  ];

  it("writes the header, per-currency decimals, losses as plain negative numbers and the uncounted row", () => {
    const [header, inr, kwd, uncounted] = lines(requirementProfitCsv(rows, { from: "2026-12-01", to: "2026-12-31" }));
    expect(header).toBe(
      "Requirement,Title,Employer,Requirement status,Currency,Invoiced before tax,Costs,Profit,Margin %,Collected (incl. tax),Still to collect (incl. tax),Period from,Period to",
    );
    expect(inr).toBe("VSG-REQ-000045,Welders for Dubai,Gulf Builders,Sourcing candidates,INR,0.00,2500.00,-2500.00,,0.00,0.00,2026-12-01,2026-12-31");
    expect(kwd).toBe("VSG-REQ-000045,Welders for Dubai,Gulf Builders,Sourcing candidates,KWD,1000.000,250.000,750.000,75.0,1000.000,0.000,2026-12-01,2026-12-31");
    expect(uncounted).toBe(",Invoices not counted to a requirement,,,AED,4500.00,0.00,4500.00,100.0,4500.00,0.00,2026-12-01,2026-12-31");
  });

  it("leaves the period blank for any time", () => {
    expect(lines(requirementProfitCsv(rows.slice(0, 1), {}))[1]).toMatch(/,,$/);
  });

  it("ends a file cut at its limit with a row saying so, after the uncounted row", () => {
    const all = lines(requirementProfitCsv(rows, {}, 1000));
    expect(all).toHaveLength(5);
    expect(all[3]).toMatch(/^,Invoices not counted to a requirement,/);
    expect(all[4]).toBe(`"${cutNote(1000)}",,,,,,,,,,,,`);
    expect(cutNote(1000)).toBe("Cut at 1,000 rows. Choose a shorter period or one employer to export the rest.");
  });

  it("adds no row when nothing was cut", () => {
    expect(lines(requirementProfitCsv(rows, {}, null))).toHaveLength(4);
  });
});

describe("employerProfitCsv", () => {
  it("labels the row without an employer account and counts requirements with costs", () => {
    const rows: EmployerProfitRow[] = [
      { ...money("JPY", 100_000, 40_000), organizationId: "o1", employerName: "=HYPERLINK(evil)", requirementsWithCosts: 2 },
      { ...money("INR", 0, 99), organizationId: null, employerName: null, requirementsWithCosts: 1 },
    ];
    const [header, jpy, none] = lines(employerProfitCsv(rows, { from: "2026-12-01" }));
    expect(header).toBe(
      "Employer,Currency,Invoiced before tax,Costs,Profit,Margin %,Collected (incl. tax),Still to collect (incl. tax),Requirements with costs,Period from,Period to",
    );
    expect(jpy).toBe("'=HYPERLINK(evil),JPY,100000,40000,60000,60.0,100000,0,2,2026-12-01,");
    expect(none).toBe("No employer account,INR,0.00,0.99,-0.99,,0.00,0.00,1,2026-12-01,");
    expect(lines(employerProfitCsv(rows, {}, 1000))).toEqual([header, expect.any(String), expect.any(String), `"${cutNote(1000)}",,,,,,,,,,`]);
  });
});

describe("costLinesCsv", () => {
  const line = (over: Partial<CostLine> = {}): CostLine => ({
    id: "c1",
    requirementId: "r1",
    requirementCode: "VSG-REQ-000045",
    requirementTitle: "Welders, Dubai",
    employerName: null,
    category: "visa_processing",
    amountMinor: 1_234_567,
    currency: "AED",
    spentOn: "2026-11-30",
    paidTo: "=cmd|' /C calc'!A0",
    note: 'Paid "in full"',
    receipt: null,
    createdByName: "Finance Staff",
    createdAt: new Date("2026-11-30T20:00:00.000Z"),
    ...over,
  });

  it("writes every column, neutralises formulas and uses the platform day for Added on", () => {
    const [header, row, withReceipt] = lines(
      costLinesCsv(
        [line(), line({ receipt: { id: "f1", name: "bill.pdf", size: 1, mimeType: "application/pdf", url: "/api/v1/files/f1" }, currency: "KWD", amountMinor: 12_345, paidTo: "IndiGo", note: null })],
        "Asia/Kolkata",
      ),
    );
    expect(header).toBe("Date paid,Requirement,Title,Employer,What for,Paid to,Amount,Currency,Note,Receipt attached,Added by,Added on");
    expect(row).toBe(`2026-11-30,VSG-REQ-000045,"Welders, Dubai",,Visa processing,'=cmd|' /C calc'!A0,12345.67,AED,"Paid ""in full""",No,Finance Staff,2026-12-01`);
    expect(withReceipt).toBe("2026-11-30,VSG-REQ-000045,\"Welders, Dubai\",,Visa processing,IndiGo,12.345,KWD,,Yes,Finance Staff,2026-12-01");
    expect(withReceipt).not.toContain("/api/v1/files");
  });

  it("ends a file cut at its limit with a row saying so in the first column", () => {
    const all = lines(costLinesCsv([line()], "Asia/Kolkata", 10_000));
    expect(all).toHaveLength(3);
    expect(all[2]).toBe(`"${cutNote(10_000)}",,,,,,,,,,,`);
    expect(cutNote(10_000)).toMatch(/^Cut at 10,000 rows./);
  });
});
