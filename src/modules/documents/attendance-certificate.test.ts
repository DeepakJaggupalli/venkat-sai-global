import { PDFDocument, PDFPage } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

import { DOCUMENT_KIND_LABELS, defaultDocumentContent, documentContentSchema, isCertificateKind } from "./content";
import { renderDocumentPdf } from "./render-pdf";
import { ATTENDANCE_DISCLAIMER, DEFAULT_TEMPLATES, templateProblems } from "./templates";

const SIGNATORY = { name: "", title: "Authorised Signatory", place: "Visakhapatnam" };
const FACTS = { holderName: "Ravi Kumar", programme: "6G pipe welding", role: "Pipe welder", startDate: "2026-11-02", endDate: "2026-11-27", attendance: "18 of 20 class days (90%)" };

describe("certificate of attendance", () => {
  it("is a certificate with its own label and a valid standard template", () => {
    expect(isCertificateKind("attendance_certificate")).toBe(true);
    expect(DOCUMENT_KIND_LABELS.attendance_certificate).toBe("Certificate of attendance");
    expect(templateProblems(DEFAULT_TEMPLATES.attendance_certificate)).toEqual([]);
  });

  it("states the real attendance, the trade and the dates, and never a result", () => {
    const c = defaultDocumentContent("attendance_certificate", FACTS, SIGNATORY);
    expect(documentContentSchema.safeParse(c).success).toBe(true);
    expect(c.title).toBe("Certificate of Attendance");
    expect(c.body).toContain("6G pipe welding");
    expect(c.body).toContain("Pipe welder");
    expect(c.body).toContain("18 of 20 class days (90%)");
    expect(c.body).not.toMatch(/\b(passed|qualified|licen[cs]ed|guarantee)\b/i);
    expect(c.result ?? "").toBe("");
  });

  it("leaves out the optional parts when they are unknown", () => {
    const c = defaultDocumentContent("attendance_certificate", { holderName: "Sita Devi", programme: "Rigging basics" }, SIGNATORY);
    expect(c.body).toContain("Rigging basics");
    expect(c.body).not.toContain("attending");
    expect(c.body).not.toContain("trade of");
  });

  it("prints one landscape page carrying the attendance-only note", async () => {
    const pdf = await renderDocumentPdf({
      kind: "attendance_certificate",
      code: "VSG-DOC-000002",
      content: defaultDocumentContent("attendance_certificate", { ...FACTS, holderName: "రవి Kumar" }, SIGNATORY),
      verificationCodeDisplay: "ABCD-EFGH-JKMN",
      verifyUrl: "https://example.test/verify-certificate/ABCD-EFGH-JKMN",
      fallbackIssueDate: "2026-11-27",
      draft: true,
    });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getWidth()).toBeGreaterThan(doc.getPage(0).getHeight());
    expect(ATTENDANCE_DISCLAIMER).toMatch(/attendance only/);
  });

  it("never prints a result line, even when one was typed on the edit page", async () => {
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      await renderDocumentPdf({
        kind: "attendance_certificate",
        code: "VSG-DOC-000003",
        content: { ...defaultDocumentContent("attendance_certificate", FACTS, SIGNATORY), result: "Passed" },
        verificationCodeDisplay: "ABCD-EFGH-JKMN",
        verifyUrl: "https://example.test/verify-certificate/ABCD-EFGH-JKMN",
        fallbackIssueDate: "2026-11-27",
        draft: false,
      });
      const printed = drawText.mock.calls.map(([text]) => text);
      expect(printed.some((t) => t.startsWith("Result:"))).toBe(false);
      expect(printed.join(" ")).toContain("attendance only");
    } finally {
      drawText.mockRestore();
    }
  });
});
