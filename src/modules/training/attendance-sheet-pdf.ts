/**
 * Printable attendance sheet (pure: no database; unit-tested in attendance-sheet-pdf.test.ts). A4 landscape, standard
 * Helvetica through the WinAnsi sanitiser (names in other scripts print as "?" instead of failing), up to 14 date
 * columns and 22 trainees per page; wider or longer registers continue on more pages. Names only: no phone numbers,
 * emails, passport details or photos. A blank sheet prints the names and dates for marking by hand.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

import { BRAND } from "@/config/site";
import type { AttendanceStatus } from "@/db/schema/training";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";
import { drawLetterhead, drawLetterheadFooter, type LetterheadInput } from "@/server/pdf/letterhead";

import { ATTENDANCE_MARK } from "./batch-days-rules";

export const SHEET_DATES_PER_PAGE = 14;
export const SHEET_ROWS_PER_PAGE = 22;
/** Empty date columns on a sheet with no dates (for handwriting). */
export const SHEET_EMPTY_DATE_COLUMNS = 6;
export const SHEET_LEGEND = "P present, L late, A absent, E on leave";
export const SHEET_FOOTER = `${BRAND.name} - attendance record, not a certificate`;

type Mark = "P" | "L" | "A" | "E" | "";

export type AttendanceSheetRow = { no: number; name: string; marks: Record<string, Mark>; presentDays: number | null };

export type AttendanceSheetModel = {
  orgName: string;
  title: string;
  batchCode: string;
  batchTitle: string;
  courseTitle: string;
  trade: string | null;
  trainers: string;
  venue: string | null;
  classTime: string | null;
  /** YYYY-MM-DD; empty on a sheet for any days. */
  dates: string[];
  /** The dates the sheet covers, printed next to the title ("2 September 2026 to 1 November 2026"); null when none was given. */
  period: string | null;
  rows: AttendanceSheetRow[];
  printedOn: string;
  blank: boolean;
};

/** Builds the sheet: one row per trainee (names only), marks per date, and days attended over the sheet's dates. */
export function attendanceSheetModel(input: {
  batch: { code: string; title: string; trade: string | null; venue: string | null; city: string | null };
  courseTitle: string;
  trainers: readonly string[];
  classTime: string | null;
  dates: readonly string[];
  learners: readonly { enrolmentId: string; name: string }[];
  /** date → enrolmentId → status. */
  marks: ReadonlyMap<string, ReadonlyMap<string, AttendanceStatus>>;
  printedOn: string;
  /** The range the sheet was asked for (at most 62 days), so a partial sheet always says which days it holds. */
  range?: { from: string; to: string };
  blank: boolean;
}): AttendanceSheetModel {
  const dates = [...input.dates];
  return {
    orgName: BRAND.legalEntity,
    title: "Attendance sheet",
    batchCode: input.batch.code,
    batchTitle: input.batch.title,
    courseTitle: input.courseTitle,
    trade: input.batch.trade,
    trainers: input.trainers.join(", "),
    venue: [input.batch.venue, input.batch.city].filter(Boolean).join(", ") || null,
    classTime: input.classTime,
    dates,
    period: input.range ? `${longDate(input.range.from)} to ${longDate(input.range.to)}` : null,
    rows: input.learners.map((l, i) => {
      const marks: Record<string, Mark> = {};
      let present = 0;
      for (const d of dates) {
        const status = input.blank ? undefined : input.marks.get(d)?.get(l.enrolmentId);
        marks[d] = status ? ATTENDANCE_MARK[status] : "";
        if (status === "present" || status === "late") present += 1;
      }
      return { no: i + 1, name: l.name, marks, presentDays: input.blank ? null : present };
    }),
    printedOn: input.printedOn,
    blank: input.blank,
  };
}

/** "2 September 2026" (calendar dates, so UTC). */
function longDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

function chunk<T>(list: readonly T[], size: number): T[][] {
  if (!list.length) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Number of pages a sheet prints: date groups × trainee groups. */
export function sheetPageCount(model: Pick<AttendanceSheetModel, "dates" | "rows">): number {
  return chunk(model.dates, SHEET_DATES_PER_PAGE).length * chunk(model.rows, SHEET_ROWS_PER_PAGE).length;
}

const INK = rgb(0.04, 0.04, 0.045);
const GREY = rgb(0.36, 0.36, 0.4);
const LINE = rgb(0.75, 0.75, 0.78);
const SHADE = rgb(0.95, 0.96, 0.97);

const W = 841.89;
const H = 595.28;
const X = 30;
const COL = { no: 26, name: 170, date: 30, days: 50 } as const;
const ROW_H = 17;

/** "02 Dec" (calendar dates, so UTC). */
function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

function fit(text: string, font: PDFFont, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > width) t = t.slice(0, -1);
  return `${t}...`;
}

function cell(page: PDFPage, x: number, y: number, w: number, h: number, shade = false): void {
  page.drawRectangle({ x, y, width: w, height: h, borderColor: LINE, borderWidth: 0.6, color: shade ? SHADE : undefined });
}

/**
 * `letterhead` (brand.letterhead_reports): the one letterhead in a compact landscape header and its footer as one line
 * at the foot of each page (the sign-off block moves up a little); null = the previous look.
 */
export async function renderAttendanceSheetPdf(model: AttendanceSheetModel, letterhead: LetterheadInput | null = null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${model.title} - ${model.batchCode}`);
  doc.setAuthor(model.orgName);
  doc.setCreator(BRAND.name);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const clean = makeWinAnsiSanitizer(regular);
  const lift = letterhead ? 8 : 0;

  const dateGroups: (string | null)[][] = model.dates.length ? chunk(model.dates, SHEET_DATES_PER_PAGE) : [Array.from({ length: SHEET_EMPTY_DATE_COLUMNS }, () => null)];
  const rowGroups = chunk(model.rows, SHEET_ROWS_PER_PAGE);
  const total = dateGroups.length * rowGroups.length;
  let pageNo = 0;

  for (const dates of dateGroups) {
    for (const rows of rowGroups) {
      pageNo += 1;
      const page = doc.addPage([W, H]);
      let y = H - 40;
      const printed = clean(`Printed ${model.printedOn}`);
      if (letterhead) y = drawLetterhead(page, { regular, bold }, letterhead, { x: X, top: H - 18, width: W - 2 * X, orientation: "landscape", aside: printed });
      else {
        page.drawText(clean(BRAND.name.toUpperCase()), { x: X, y, size: 9, font: bold, color: GREY });
        page.drawText(printed, { x: W - X - regular.widthOfTextAtSize(printed, 8), y, size: 8, font: regular, color: GREY });
        y -= 20;
      }
      const title = clean(`${model.title}${model.blank ? " (blank)" : ""}`);
      page.drawText(title, { x: X, y, size: 15, font: bold, color: INK });
      if (model.period) page.drawText(clean(model.period), { x: X + bold.widthOfTextAtSize(title, 15) + 12, y, size: 11, font: regular, color: INK });
      const code = clean(model.batchCode);
      page.drawText(code, { x: W - X - bold.widthOfTextAtSize(code, 11), y, size: 11, font: bold, color: INK });
      y -= 16;
      const facts = [
        `Batch: ${model.batchTitle}`,
        `Course: ${model.courseTitle}`,
        model.trade ? `Trade: ${model.trade}` : null,
        model.trainers ? `Trainers: ${model.trainers}` : null,
        model.venue ? `Venue: ${model.venue}` : null,
        model.classTime ? `Class time: ${model.classTime}` : null,
      ].filter((v): v is string => !!v);
      // Two lines of facts at most, so the table always starts at the same height.
      const line1 = fit(clean(facts.slice(0, 3).join("   |   ")), regular, 9, W - 2 * X);
      const line2 = fit(clean(facts.slice(3).join("   |   ")), regular, 9, W - 2 * X);
      page.drawText(line1, { x: X, y, size: 9, font: regular, color: INK });
      y -= 12;
      if (line2) page.drawText(line2, { x: X, y, size: 9, font: regular, color: INK });
      y -= 18;

      // Header row.
      const sigX = X + COL.no + COL.name + dates.length * COL.date + COL.days;
      const sigW = W - X - sigX;
      const headerH = 22;
      const top = y;
      let x = X;
      cell(page, x, top - headerH, COL.no, headerH, true);
      page.drawText("No.", { x: x + 4, y: top - 14, size: 8, font: bold, color: INK });
      x += COL.no;
      cell(page, x, top - headerH, COL.name, headerH, true);
      page.drawText("Trainee", { x: x + 4, y: top - 14, size: 8, font: bold, color: INK });
      x += COL.name;
      for (const d of dates) {
        cell(page, x, top - headerH, COL.date, headerH, true);
        if (d) {
          const [day, month] = shortDate(d).split(" ");
          page.drawText(day ?? "", { x: x + (COL.date - bold.widthOfTextAtSize(day ?? "", 8)) / 2, y: top - 10, size: 8, font: bold, color: INK });
          page.drawText(month ?? "", { x: x + (COL.date - regular.widthOfTextAtSize(month ?? "", 7)) / 2, y: top - 19, size: 7, font: regular, color: GREY });
        }
        x += COL.date;
      }
      cell(page, x, top - headerH, COL.days, headerH, true);
      page.drawText("Days", { x: x + 4, y: top - 10, size: 8, font: bold, color: INK });
      page.drawText("present", { x: x + 4, y: top - 19, size: 7, font: regular, color: GREY });
      x += COL.days;
      cell(page, x, top - headerH, sigW, headerH, true);
      page.drawText("Signature", { x: x + 4, y: top - 14, size: 8, font: bold, color: INK });

      // Trainee rows.
      let rowTop = top - headerH;
      for (const row of rows) {
        x = X;
        cell(page, x, rowTop - ROW_H, COL.no, ROW_H);
        page.drawText(String(row.no), { x: x + 4, y: rowTop - 12, size: 8.5, font: regular, color: INK });
        x += COL.no;
        cell(page, x, rowTop - ROW_H, COL.name, ROW_H);
        page.drawText(fit(clean(row.name), regular, 8.5, COL.name - 8), { x: x + 4, y: rowTop - 12, size: 8.5, font: regular, color: INK });
        x += COL.name;
        for (const d of dates) {
          cell(page, x, rowTop - ROW_H, COL.date, ROW_H);
          const mark = d ? (row.marks[d] ?? "") : "";
          if (mark) page.drawText(mark, { x: x + (COL.date - bold.widthOfTextAtSize(mark, 9)) / 2, y: rowTop - 12, size: 9, font: bold, color: INK });
          x += COL.date;
        }
        cell(page, x, rowTop - ROW_H, COL.days, ROW_H);
        if (row.presentDays !== null && model.dates.length) {
          const days = String(row.presentDays);
          page.drawText(days, { x: x + (COL.days - regular.widthOfTextAtSize(days, 8.5)) / 2, y: rowTop - 12, size: 8.5, font: regular, color: INK });
        }
        x += COL.days;
        cell(page, x, rowTop - ROW_H, sigW, ROW_H);
        rowTop -= ROW_H;
      }
      if (!rows.length) {
        page.drawText("No trainees in this batch yet.", { x: X + 4, y: rowTop - 14, size: 9, font: regular, color: GREY });
      }

      // Legend, trainer sign-off and footer.
      page.drawText(SHEET_LEGEND, { x: X, y: 74 + lift, size: 8.5, font: regular, color: INK });
      page.drawText("Trainer's signature", { x: X, y: 46 + lift, size: 8.5, font: regular, color: INK });
      page.drawLine({ start: { x: X + 85, y: 45 + lift }, end: { x: X + 285, y: 45 + lift }, thickness: 0.6, color: INK });
      page.drawText("Date", { x: X + 310, y: 46 + lift, size: 8.5, font: regular, color: INK });
      page.drawLine({ start: { x: X + 335, y: 45 + lift }, end: { x: X + 455, y: 45 + lift }, thickness: 0.6, color: INK });
      page.drawText(clean(SHEET_FOOTER), { x: X, y: 22 + lift, size: 7.5, font: regular, color: GREY });
      const pageText = `Page ${pageNo} of ${total}`;
      page.drawText(pageText, { x: W - X - regular.widthOfTextAtSize(pageText, 7.5), y: 22 + lift, size: 7.5, font: regular, color: GREY });
      if (letterhead) drawLetterheadFooter(page, { regular, bold }, letterhead, { x: X, width: W - 2 * X, orientation: "landscape", bottom: 12 });
    }
  }
  return doc.save();
}
