/**
 * Candidate pack for one booking date (interview day, trade test or training seats): cover pages with the date's
 * details and a numbered table of the people booked, then each person's documents in table order. Pure (no database
 * or files): the route handler /admin/bookings/[id]/pack authorises, loads and merges the documents; this module picks
 * the people, their order and where their pages come from, and draws the cover and the summary pages for people
 * whose documents are not attached (standard fonts, WinAnsi only).
 */
import { PDFDocument, rgb, StandardFonts, type Color, type PDFFont, type PDFPage } from "pdf-lib";

import type { PlatformPermission } from "@/config/permissions";
import { BRAND } from "@/config/site";
import type { BookingSlotKind, SlotBookingOutcome, SlotBookingStatus } from "@/db/schema/bookings";
import { slugify } from "@/lib/http";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";
import { drawLetterhead, drawLetterheadFooter, letterheadFooterHeight, type LetterheadInput } from "@/server/pdf/letterhead";

import type { BookingPackLink, PackProfileMatch } from "./queries";
import { formatClock, formatSlotDate, formatTimeRange, sameName, seatsLabel, venueNow } from "./rules";
import { BOOKING_KIND_LABELS, BOOKING_OUTCOME_LABELS, BOOKING_STATUS_LABELS, BOOKINGS_PERMISSION } from "./schemas";

/** At most this many people in one pack, the bulk printing cap (BULK_PRINT_MAX), so a download stays within its time limit. */
export const PACK_MAX_PEOPLE = 100;

/** The date page's permission plus the single CV pack's (candidates.view and candidates.view_documents). */
export const CANDIDATE_PACK_PERMISSIONS = [BOOKINGS_PERMISSION, "candidates.view", "candidates.view_documents"] satisfies PlatformPermission[];

/** The booking fields the pack uses (a StaffBookingItem fits): never phone numbers or emails. */
export type PackBooking = {
  id: string;
  code: string;
  name: string;
  trade: string;
  organizationName: string | null;
  seats: number;
  status: SlotBookingStatus;
  outcome: SlotBookingOutcome | null;
};

export type PackSlot = {
  code: string;
  kind: BookingSlotKind;
  title: string;
  trade: string;
  /** YYYY-MM-DD and "HH:MM" at the venue. */
  date: string;
  startTime: string;
  endTime: string | null;
  venue: string;
  employerName: string | null;
  countryCode: string | null;
};

/** Where a person's pages come from: their People Portal CV pack, their CV submission pack, or a summary of the booking. */
export type PackSource = { kind: "candidate"; candidateId: string } | { kind: "cv_submission"; cvSubmissionId: string } | { kind: "group" } | { kind: "booking" };

export type PackRow = { no: number; booking: PackBooking; source: PackSource };

type Detail = { label: string; value: string };

/** The profile when its display or legal name is the booking's name (sameName). */
function profileNamed(name: string, profile: PackProfileMatch | null): PackProfileMatch | null {
  return profile && (sameName(name, profile.displayName) || sameName(name, profile.legalName ?? "")) ? profile : null;
}

/**
 * A group booking (travel agency or company: the name is its contact person) gets a summary page. Anyone else gets
 * documents only under the booking's name, because a shared number or a signed-in relative or agent proves nothing:
 * the profile of the account the booking was made from, else the one with the booking's verified number, else the
 * newest CV submission from that number; a profile without a resume gives way to such a CV submission. On interview
 * days the pack goes to the employer's panel, so nothing is attached for someone under 18 (CONVENTIONS 15.6), nor,
 * without a profile under the booking's name, when the number's or the booker's profile is a minor's (the CV sent
 * from it may be theirs).
 */
export function packSource(booking: Pick<PackBooking, "name" | "organizationName">, link: BookingPackLink | undefined, slotKind: BookingSlotKind): PackSource {
  if (booking.organizationName) return { kind: "group" };
  if (!link) return { kind: "booking" };
  const profile = profileNamed(booking.name, link.ownProfile) ?? profileNamed(booking.name, link.phoneProfile);
  const minor = profile ? profile.isMinor : Boolean(link.ownProfile?.isMinor || link.phoneProfile?.isMinor);
  if (minor && slotKind === "interview") return { kind: "booking" };
  const submission = link.submissions.find((s) => sameName(booking.name, s.name));
  if (profile && (profile.hasResume || !submission)) return { kind: "candidate", candidateId: profile.candidateId };
  if (submission) return { kind: "cv_submission", cvSubmissionId: submission.id };
  return { kind: "booking" };
}

const STATUS_ORDER = { attended: 0, booked: 1, no_show: 2, cancelled: 3 } as const satisfies Record<SlotBookingStatus, number>;

/**
 * The people in the pack: every booking that is not cancelled, those who came first, then those still expected, then
 * those who did not come (booking order within each), numbered from 1 and capped at `max`. `total` counts them all.
 */
export function buildPackRows(
  bookings: readonly PackBooking[],
  links: ReadonlyMap<string, BookingPackLink>,
  slotKind: BookingSlotKind,
  max = PACK_MAX_PEOPLE,
): { rows: PackRow[]; total: number } {
  const active = bookings.filter((b) => b.status !== "cancelled").sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  return {
    rows: active.slice(0, max).map((booking, i) => ({ no: i + 1, booking, source: packSource(booking, links.get(booking.id), slotKind) })),
    total: active.length,
  };
}

/** "Ravi Kumar", or for a group booking "Sri Sai Travels (contact: Ravi Kumar), 5 seats" (as on the attendance sheet). */
export function packRowName(booking: Pick<PackBooking, "name" | "organizationName" | "seats">): string {
  return booking.organizationName ? `${booking.organizationName} (contact: ${booking.name}), ${seatsLabel(booking.seats)}` : booking.name;
}

/** Cover table cells: No., booking code, name, trade, booking status and (when shown) the interview result. */
export function packTableCells(row: PackRow, showResult: boolean): string[] {
  const b = row.booking;
  const cells = [String(row.no), b.code, packRowName(b), b.trade, BOOKING_STATUS_LABELS[b.status]];
  if (showResult) cells.push(b.outcome ? BOOKING_OUTCOME_LABELS[b.outcome] : "-");
  return cells;
}

/**
 * The page for a person whose documents are not attached, or a group booking: what the booking holds, nothing more.
 * It never says why (no match is not proof that nothing is on file, and a minor's age is not for the panel).
 */
export function packSummary(row: PackRow): { heading: string; details: Detail[]; note: string } {
  const b = row.booking;
  const details: Detail[] = b.organizationName
    ? [
        { label: "Company / agency", value: b.organizationName },
        { label: "Contact person", value: b.name },
        { label: "Seats booked", value: String(b.seats) },
      ]
    : [];
  details.push({ label: "Trade", value: b.trade }, { label: "Booking code", value: b.code }, { label: "Booking status", value: BOOKING_STATUS_LABELS[b.status] });
  if (b.outcome) details.push({ label: "Result", value: BOOKING_OUTCOME_LABELS[b.outcome] });
  return {
    heading: `${row.no}. ${b.organizationName ?? b.name}`,
    details,
    note: b.organizationName ? "Group booking: the workers' names and CVs were not given with the booking." : "No CV is attached for this person.",
  };
}

const FILE_KIND = { interview: "interview", trade_test: "trade-test", training: "training" } as const satisfies Record<BookingSlotKind, string>;

/** "interview-pack-vsg-slt-000123-2026-12-05.pdf" (the date of the slot). */
export function packFilename(slot: Pick<PackSlot, "kind" | "code" | "date">): string {
  return `${FILE_KIND[slot.kind]}-pack-${slugify(slot.code)}-${slugify(slot.date)}.pdf`;
}

function countryName(code: string | null): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

const PANEL = { interview: "the interview panel", trade_test: "the trade test panel", training: "the trainers" } as const satisfies Record<BookingSlotKind, string>;

export type PackCoverModel = {
  /** "Interview day candidate pack". */
  heading: string;
  title: string;
  details: Detail[];
  /** Interview days (or any recorded result): the table has a Result column. */
  showResult: boolean;
  footer: { left: string; right: string };
};

/** The cover's words: slot details (employer and country on interview days only, as on the date page) and the footer. */
export function packCoverModel(input: { slot: PackSlot; courseTitle: string | null; rows: readonly PackRow[]; total: number; now: Date }): PackCoverModel {
  const { slot, rows, total } = input;
  const interview = slot.kind === "interview";
  const details = [
    { label: "Trade", value: slot.trade },
    { label: "Employer", value: interview ? slot.employerName : null },
    { label: "Country of the jobs", value: interview ? countryName(slot.countryCode) : null },
    { label: "Course", value: input.courseTitle },
    { label: "Date", value: formatSlotDate(slot.date) },
    { label: "Time", value: formatTimeRange(slot.startTime, slot.endTime) },
    { label: "Venue", value: slot.venue },
    { label: "Reference", value: slot.code },
    { label: "People in this pack", value: total > rows.length ? `${rows.length} of the ${total} people booked (at most ${PACK_MAX_PEOPLE} in one pack)` : String(rows.length) },
  ];
  const generated = venueNow(input.now);
  return {
    heading: `${BOOKING_KIND_LABELS[slot.kind]} candidate pack`,
    title: slot.title,
    details: details.filter((d): d is Detail => Boolean(d.value?.trim())),
    showResult: interview || rows.some((r) => r.booking.outcome),
    footer: {
      left: `Confidential - prepared by ${BRAND.name} for ${PANEL[slot.kind]}`,
      right: `Generated ${formatSlotDate(generated.date)}, ${formatClock(generated.time)} (India time)`,
    },
  };
}

/** Row indexes per page: as many rows as fit, and at least one on every page (a row taller than a page still goes). */
export function paginateRows(heights: readonly number[], firstRoom: number, room: number): number[][] {
  const pages: number[][] = [[]];
  let left = firstRoom;
  heights.forEach((height, i) => {
    const page = pages[pages.length - 1]!;
    if (height > left && page.length) {
      pages.push([i]);
      left = room - height;
    } else {
      page.push(i);
      left -= height;
    }
  });
  return pages;
}

// ---------------------------------------------------------------------------
// Drawing (A4, the invoice PDF's palette)
// ---------------------------------------------------------------------------

const PAGE: [number, number] = [595.28, 841.89];
const MARGIN = 42;
const CONTENT_W = PAGE[0] - 2 * MARGIN;
/** The table stops above the footer. */
const TABLE_BOTTOM = MARGIN + 28;
const LABEL_W = 112;
const CONTINUED_H = 22;
const HEADER_ROW_H = 19;
const BODY = 9;
const LEADING = 11;
const ROW_PAD = 7;
const GAP = 6;
const PAGE_COL_W = 30;
const INK = rgb(0.039, 0.039, 0.043);
const MUTED = rgb(0.357, 0.38, 0.439);
const LINE = rgb(0.914, 0.922, 0.937);
const ACCENT = rgb(0.055, 0.647, 0.914);
/** Fixed widths; Name (index 2) takes the rest. The Result column is last (interview days). */
const COLUMNS: readonly { header: string; width: number }[] = [
  { header: "No.", width: 22 },
  { header: "Booking code", width: 82 },
  { header: "Name", width: 0 },
  { header: "Trade", width: 92 },
  { header: "Status", width: 58 },
  { header: "Result", width: 58 },
];

type Fonts = { regular: PDFFont; bold: PDFFont; clean: (text: string) => string };

async function embedFonts(doc: PDFDocument): Promise<Fonts> {
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  return { regular, bold: await doc.embedFont(StandardFonts.HelveticaBold), clean: makeWinAnsiSanitizer(regular) };
}

function setInfo(doc: PDFDocument, title: string): void {
  doc.setTitle(title);
  doc.setAuthor(BRAND.name);
  doc.setCreator(BRAND.name);
  doc.setProducer(BRAND.name);
}

/** Greedy word wrap; a word wider than the line is broken. */
function wrapText(text: string, measure: (s: string) => number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const ch of word) {
        if (line && measure(line + ch) > width) {
          lines.push(line);
          line = ch;
        } else line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

function wrapFor(f: Fonts, text: string, font: PDFFont, size: number, width: number): string[] {
  return wrapText(f.clean(text), (s) => font.widthOfTextAtSize(s, size), width);
}

/** One line of already sanitised text whose top is at `top`. */
function put(page: PDFPage, text: string, x: number, top: number, font: PDFFont, size: number, color: Color = INK): void {
  page.drawText(text, { x, y: top - size, size, font, color });
}

function putRight(page: PDFPage, text: string, right: number, top: number, font: PDFFont, size: number, color: Color = INK): void {
  put(page, text, right - font.widthOfTextAtSize(text, size), top, font, size, color);
}

/**
 * The top of a cover or summary page: accent rule, brand line, heading, optional subtitle and label / value details.
 * `page` null only measures. Returns the height used, with the space below it. With a letterhead (brand.letterhead_packs)
 * it replaces the accent rule and brand line.
 */
function drawTop(page: PDFPage | null, f: Fonts, top: { heading: string; title?: string; details: readonly Detail[] }, letterhead: LetterheadInput | null = null): number {
  const draw = (text: string, x: number, y: number, font: PDFFont, size: number, color: Color = INK) => {
    if (page) put(page, text, x, y, font, size, color);
  };
  let y = PAGE[1] - MARGIN;
  if (letterhead) y = drawLetterhead(page, f, letterhead, { x: MARGIN, top: y, width: CONTENT_W, orientation: "portrait" });
  else {
    page?.drawRectangle({ x: MARGIN, y: y - 3, width: 56, height: 3, color: ACCENT });
    y -= 16;
    draw(f.clean(BRAND.name.toUpperCase()), MARGIN, y, f.bold, 7.5, MUTED);
    y -= 14;
  }
  for (const line of wrapFor(f, top.heading, f.bold, 20, CONTENT_W)) {
    draw(line, MARGIN, y, f.bold, 20);
    y -= 24;
  }
  y -= 4;
  for (const line of top.title ? wrapFor(f, top.title, f.bold, 13, CONTENT_W) : []) {
    draw(line, MARGIN, y, f.bold, 13);
    y -= 17;
  }
  y -= 8;
  for (const d of top.details) {
    // Label baseline level with the first line of the value.
    draw(f.clean(d.label), MARGIN, y - 2, f.bold, 8, MUTED);
    for (const line of wrapFor(f, d.value, f.regular, 10, CONTENT_W - LABEL_W)) {
      draw(line, MARGIN + LABEL_W, y, f.regular, 10);
      y -= 13;
    }
    y -= 3;
  }
  return PAGE[1] - MARGIN - y + 10;
}

/** The summary page (packSummary) as a one-page PDF in the cover's style. */
export async function renderPackSummary(row: PackRow, letterhead: LetterheadInput | null = null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const f = await embedFonts(doc);
  const summary = packSummary(row);
  const page = doc.addPage(PAGE);
  if (letterhead) drawLetterheadFooter(page, f, letterhead, { x: MARGIN, width: CONTENT_W, orientation: "portrait" });
  let y = PAGE[1] - MARGIN - drawTop(page, f, summary, letterhead);
  for (const line of wrapFor(f, summary.note, f.regular, 10, CONTENT_W)) {
    put(page, line, MARGIN, y, f.regular, 10);
    y -= 13;
  }
  setInfo(doc, summary.heading);
  return doc.save();
}

/**
 * Insert the cover pages in front of the pages already in `doc` (each person's documents in row order, row i starting
 * at page index `starts[i]`): the date's details, then the table of people with the page their documents start on;
 * the confidentiality line and generation time on every cover page. Sets the document title. Returns the cover pages.
 */
export async function addPackCover(doc: PDFDocument, model: PackCoverModel, rows: readonly PackRow[], starts: readonly number[], letterhead: LetterheadInput | null = null): Promise<number> {
  const f = await embedFonts(doc);
  /** With the letterhead its footer sits at the foot of each cover page and the cover footer moves up by its height. */
  const lift = letterhead ? letterheadFooterHeight(letterhead, "portrait") : 0;
  const columns = (model.showResult ? COLUMNS : COLUMNS.slice(0, -1)).map((c) => ({ ...c }));
  columns[2]!.width = CONTENT_W - PAGE_COL_W - columns.reduce((sum, c) => sum + c.width + GAP, 0);
  const colX = columns.map((_, i) => MARGIN + columns.slice(0, i).reduce((sum, c) => sum + c.width + GAP, 0));
  const right = MARGIN + CONTENT_W;

  const cells = rows.map((row) => packTableCells(row, model.showResult).map((text, i) => wrapFor(f, text, f.regular, BODY, columns[i]!.width)));
  const heights = cells.map((row) => Math.max(...row.map((lines) => lines.length)) * LEADING + ROW_PAD);
  const top = { heading: model.heading, title: model.title, details: model.details };
  const pages = paginateRows(heights, PAGE[1] - MARGIN - drawTop(null, f, top, letterhead) - HEADER_ROW_H - TABLE_BOTTOM - lift, PAGE[1] - MARGIN - CONTINUED_H - HEADER_ROW_H - TABLE_BOTTOM - lift);
  const footerLeft = f.clean(model.footer.left);
  const footerRight = f.clean(model.footer.right);

  pages.forEach((indexes, p) => {
    const page = doc.insertPage(p, PAGE);
    let y = PAGE[1] - MARGIN;
    if (p === 0) y -= drawTop(page, f, top, letterhead);
    else {
      put(page, f.clean(`${model.heading} (continued)`), MARGIN, y, f.bold, 9, MUTED);
      y -= CONTINUED_H;
    }
    columns.forEach((c, i) => put(page, c.header, colX[i]!, y, f.bold, 7.5, MUTED));
    putRight(page, "Page", right, y, f.bold, 7.5, MUTED);
    page.drawRectangle({ x: MARGIN, y: y - 13, width: CONTENT_W, height: 0.75, color: INK });
    y -= HEADER_ROW_H;
    for (const i of indexes) {
      cells[i]!.forEach((lines, c) => lines.forEach((line, l) => put(page, line, colX[c]!, y - 3 - l * LEADING, f.regular, BODY)));
      putRight(page, String(pages.length + starts[i]! + 1), right, y - 3, f.regular, BODY);
      y -= heights[i]!;
      page.drawRectangle({ x: MARGIN, y, width: CONTENT_W, height: 0.5, color: LINE });
    }
    page.drawRectangle({ x: MARGIN, y: MARGIN + 14 + lift, width: CONTENT_W, height: 0.75, color: LINE });
    put(page, footerLeft, MARGIN, MARGIN + 7.5 + lift, f.regular, 7.5, MUTED);
    putRight(page, footerRight, right, MARGIN + 7.5 + lift, f.regular, 7.5, MUTED);
    if (letterhead) drawLetterheadFooter(page, f, letterhead, { x: MARGIN, width: CONTENT_W, orientation: "portrait" });
  });

  setInfo(doc, `${model.heading} - ${model.title}`);
  return pages.length;
}
