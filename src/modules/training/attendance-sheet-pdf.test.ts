import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import type { AttendanceStatus } from "@/db/schema/training";

import { attendanceSheetModel, renderAttendanceSheetPdf, sheetPageCount, SHEET_DATES_PER_PAGE, SHEET_ROWS_PER_PAGE } from "./attendance-sheet-pdf";
import { addDays } from "./rules";

const STATUSES: AttendanceStatus[] = ["present", "late", "absent", "excused"];

function model(opts: { trainees: number; days: number; blank?: boolean; names?: string[] }) {
  const dates = Array.from({ length: opts.days }, (_, i) => addDays("2026-12-01", i));
  const learners = Array.from({ length: opts.trainees }, (_, i) => ({ enrolmentId: `e${i}`, name: opts.names?.[i] ?? `Trainee ${i + 1}` }));
  const marks = new Map(dates.map((d, di) => [d, new Map(learners.map((l, li) => [l.enrolmentId, STATUSES[(di + li) % 4]!]))]));
  return attendanceSheetModel({
    batch: { code: "VSG-BAT-000012", title: "December batch", trade: "Pipe welder", venue: "Autonagar workshop", city: "Visakhapatnam" },
    courseTitle: "6G pipe welding",
    trainers: ["Ramesh"],
    classTime: "09:00 to 13:00",
    dates,
    learners,
    marks,
    printedOn: "11 Dec 2026",
    blank: opts.blank ?? false,
  });
}

describe("attendance sheet", () => {
  it("marks each day with a letter and counts present and late days", () => {
    const m = model({ trainees: 2, days: 4 });
    expect(m.rows[0]!.marks).toEqual({ "2026-12-01": "P", "2026-12-02": "L", "2026-12-03": "A", "2026-12-04": "E" });
    expect(m.rows[0]!.presentDays).toBe(2);
    expect(m.venue).toBe("Autonagar workshop, Visakhapatnam");
  });

  it("says which dates it covers", () => {
    expect(model({ trainees: 1, days: 1 }).period).toBeNull();
    const m = attendanceSheetModel({
      batch: { code: "VSG-BAT-000012", title: "December batch", trade: null, venue: null, city: null },
      courseTitle: "6G pipe welding",
      trainers: [],
      classTime: null,
      dates: ["2026-09-02"],
      learners: [],
      marks: new Map(),
      printedOn: "11 Dec 2026",
      range: { from: "2026-09-02", to: "2026-11-01" },
      blank: false,
    });
    expect(m.period).toBe("2 September 2026 to 1 November 2026");
  });

  it("prints a blank sheet without any marks", () => {
    const m = model({ trainees: 3, days: 5, blank: true });
    for (const row of m.rows) {
      expect(Object.values(row.marks).every((x) => x === "")).toBe(true);
      expect(row.presentDays).toBeNull();
    }
  });

  it("splits 30 trainees over 20 days into 4 pages", async () => {
    const m = model({ trainees: 30, days: 20 });
    expect(SHEET_ROWS_PER_PAGE).toBeLessThan(30);
    expect(SHEET_DATES_PER_PAGE).toBeLessThan(20);
    expect(sheetPageCount(m)).toBe(4);
    const doc = await PDFDocument.load(await renderAttendanceSheetPdf(m));
    expect(doc.getPageCount()).toBe(4);
    expect(doc.getPage(0).getWidth()).toBeGreaterThan(doc.getPage(0).getHeight());
  });

  it("prints Hindi and Telugu names and a sheet with no dates", async () => {
    const m = model({ trainees: 2, days: 0, names: ["रवि कुमार", "సీత దేవి"] });
    expect(sheetPageCount(m)).toBe(1);
    const doc = await PDFDocument.load(await renderAttendanceSheetPdf(m));
    expect(doc.getPageCount()).toBe(1);
  });

  it("holds names and marks only, never contact details", () => {
    const text = JSON.stringify(model({ trainees: 5, days: 5 }));
    expect(text).not.toMatch(/\+?\d{10,}/);
    expect(text).not.toMatch(/@/);
  });
});
