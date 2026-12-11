import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { buildOwnerReportPdfModel, NOT_COMPARED, renderOwnerReportPdf, type OwnerReportPdfModel } from "./pdf";
import { fixtureReport } from "./test-fixture";

const ascii = (bytes: Uint8Array) => Buffer.from(bytes.slice(0, 5)).toString("latin1");

describe("buildOwnerReportPdfModel", () => {
  const model = buildOwnerReportPdfModel(fixtureReport(), "11 December 2026");

  it("titles the period and names the file", () => {
    expect(model.title).toBe("Weekly report");
    expect(model.period).toBe("30 Nov to 6 Dec 2026");
    expect(model.comparison).toContain("the week before");
    expect(model.filename).toBe("venkat-sai-report-week-2026-11-30.pdf");
  });

  it("prints money with its currency code, one row per currency", () => {
    const money = model.sections.find((s) => s.title === "Invoices and payments")!;
    const issued = money.rows.filter((r) => r.label.startsWith("Invoices issued"));
    expect(issued.map((r) => r.label)).toEqual(["Invoices issued (AED)", "Invoices issued (INR)"]);
    expect(issued[0]!.current).toContain("AED 12,500.00");
    expect(issued[1]!.previous).toContain("INR 0.00");
    expect(money.rows.every((r) => !r.current.includes("₹"))).toBe(true);
  });

  it("has no comparison on figures of now", () => {
    const rows = model.sections.flatMap((s) => s.rows).filter((r) => r.current.endsWith("(now)") || r.label.startsWith("Unpaid"));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.previous).toBe(NOT_COMPARED);
      expect(r.change).toBe(NOT_COMPARED);
    }
  });
});

describe("renderOwnerReportPdf", () => {
  it("makes a PDF", async () => {
    const bytes = await renderOwnerReportPdf(buildOwnerReportPdfModel(fixtureReport(["cvs"]), "11 December 2026"));
    expect(ascii(bytes)).toBe("%PDF-");
  });

  it("adds pages as the rows grow", async () => {
    const base = buildOwnerReportPdfModel(fixtureReport(["cvs"]), "11 December 2026");
    const long: OwnerReportPdfModel = {
      ...base,
      sections: Array.from({ length: 12 }, (_, i) => ({ title: `Section ${i}`, rows: Array.from({ length: 12 }, (_, j) => ({ label: `Row ${j}`, current: "1", previous: "0", change: "+1" })) })),
    };
    const one = await PDFDocument.load(await renderOwnerReportPdf(base));
    const many = await PDFDocument.load(await renderOwnerReportPdf(long));
    expect(one.getPageCount()).toBe(1);
    expect(many.getPageCount()).toBeGreaterThan(2);
  });

  it("does not fail on text outside WinAnsi (Telugu, the rupee sign)", async () => {
    const base = buildOwnerReportPdfModel(fixtureReport(["cvs"]), "11 December 2026");
    const model: OwnerReportPdfModel = { ...base, sections: [{ title: "తెలుగు ₹", rows: [{ label: "హిందీ ₹ 100", current: "₹1", previous: "0", change: "+1" }] }] };
    await expect(renderOwnerReportPdf(model)).resolves.toBeInstanceOf(Uint8Array);
  });

  it("explains an empty report", async () => {
    const bytes = await renderOwnerReportPdf(buildOwnerReportPdfModel({ ...fixtureReport([]), sections: [] }, "11 December 2026"));
    expect(ascii(bytes)).toBe("%PDF-");
  });
});
