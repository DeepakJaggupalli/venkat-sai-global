import { describe, expect, it } from "vitest";

import { emailData, emailLines, MAX_EMAIL_LINES } from "./email";
import { fixtureReport } from "./test-fixture";

describe("emailLines", () => {
  it("writes plain count lines compared with the week before", () => {
    const lines = emailLines(fixtureReport(["cvs"]));
    expect(lines[0]).toBe("New CVs: 1 (week before: 0)");
    expect(lines).toHaveLength(5);
  });

  it("never carries money amounts or currency codes", () => {
    const lines = emailLines(fixtureReport(["money", "cvs", "welfare"]));
    for (const line of lines) {
      expect(line).not.toMatch(/\b(AED|INR|SAR|USD|QAR|OMR|KWD|BHD)\b/);
      expect(line).not.toMatch(/[₹$]|\d\.\d{2}\b/);
      expect(line).not.toMatch(/Invoices|Money received|Unpaid/);
    }
  });

  it("keeps only the useful figures of now", () => {
    const lines = emailLines(fixtureReport(["travel", "welfare", "requirements"]));
    expect(lines.some((l) => l.startsWith("Workers abroad now"))).toBe(true);
    expect(lines.some((l) => l.startsWith("Help requests still open"))).toBe(true);
    expect(lines.some((l) => l.startsWith("Requirements open now"))).toBe(false);
  });

  it("leaves out sections missing from the report", () => {
    const lines = emailLines(fixtureReport(["cvs"]));
    expect(lines.some((l) => l.startsWith("Help requests"))).toBe(false);
  });

  it("caps the number of lines", () => {
    expect(emailLines(fixtureReport()).length).toBe(MAX_EMAIL_LINES);
  });
});

describe("emailData", () => {
  it("gives the template its period, lines and count", () => {
    const data = emailData(fixtureReport(["cvs"]));
    expect(data.period).toBe("30 Nov to 6 Dec 2026");
    expect(data.count).toBe(5);
    expect(data.lines.split("\n")).toHaveLength(5);
  });
});
