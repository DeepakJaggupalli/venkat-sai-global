import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  addPackCover,
  buildPackRows,
  CANDIDATE_PACK_PERMISSIONS,
  PACK_MAX_PEOPLE,
  packCoverModel,
  packFilename,
  packRowName,
  packSource,
  packSummary,
  packTableCells,
  paginateRows,
  renderPackSummary,
  type PackBooking,
  type PackRow,
  type PackSlot,
} from "./pack";
import type { BookingPackLink, PackProfileMatch } from "./queries";

function booking(id: number, over: Partial<PackBooking> = {}): PackBooking {
  return { id: `b${id}`, code: `VSG-BKG-${String(id).padStart(6, "0")}`, name: `Person ${id}`, trade: "Pipe welder 6G", organizationName: null, seats: 1, status: "booked", outcome: null, ...over };
}

const slot: PackSlot = {
  code: "VSG-SLT-000123",
  kind: "interview",
  title: "Interviews for welders and fitters",
  trade: "Pipe welder 6G",
  date: "2026-12-05",
  startTime: "09:30",
  endTime: "13:00",
  venue: "Venkat Sai testing centre, Autonagar, Visakhapatnam",
  employerName: "Example Contracting",
  countryCode: "SA",
};

const noLinks = new Map<string, BookingPackLink>();
const link = (over: Partial<BookingPackLink>): BookingPackLink => ({ ownProfile: null, phoneProfile: null, submissions: [], ...over });
const profile = (over: Partial<PackProfileMatch> = {}): PackProfileMatch => ({ candidateId: "c1", legalName: null, displayName: "Person 1", hasResume: true, isMinor: false, ...over });

describe("people in the candidate pack", () => {
  it("leaves out cancelled bookings and puts those who came first, then those expected, then those who did not come", () => {
    const bookings = [
      booking(1),
      booking(2, { status: "cancelled" }),
      booking(3, { status: "attended" }),
      booking(4, { status: "no_show" }),
      booking(5),
      booking(6, { status: "attended" }),
    ];
    const { rows, total } = buildPackRows(bookings, noLinks, "interview");
    expect(rows.map((r) => r.booking.id)).toEqual(["b3", "b6", "b1", "b5", "b4"]);
    expect(rows.map((r) => r.no)).toEqual([1, 2, 3, 4, 5]);
    expect(total).toBe(5);
    // The caller's list keeps its order (S.No on the date page).
    expect(bookings.map((b) => b.id)).toEqual(["b1", "b2", "b3", "b4", "b5", "b6"]);
  });

  it("caps the pack and still counts everyone booked", () => {
    const bookings = Array.from({ length: 5 }, (_, i) => booking(i + 1));
    const capped = buildPackRows(bookings, noLinks, "interview", 3);
    expect(capped.rows.map((r) => r.booking.id)).toEqual(["b1", "b2", "b3"]);
    expect(capped.total).toBe(5);
    expect(PACK_MAX_PEOPLE).toBe(100);
    const many = Array.from({ length: 130 }, (_, i) => booking(i + 1));
    expect(buildPackRows(many, noLinks, "interview").rows).toHaveLength(100);
  });

  it("uses the People Portal pack, the CV submission pack or a summary of the booking", () => {
    const cv = { id: "s1", name: "Person 1" };
    expect(packSource(booking(1), link({ phoneProfile: profile(), submissions: [cv] }), "interview")).toEqual({ kind: "candidate", candidateId: "c1" });
    // A profile without a resume gives way to the CV sent from the same number.
    expect(packSource(booking(1), link({ phoneProfile: profile({ hasResume: false }), submissions: [cv] }), "interview")).toEqual({ kind: "cv_submission", cvSubmissionId: "s1" });
    expect(packSource(booking(1), link({ phoneProfile: profile({ hasResume: false }) }), "interview")).toEqual({ kind: "candidate", candidateId: "c1" });
    expect(packSource(booking(1), link({ submissions: [cv] }), "interview")).toEqual({ kind: "cv_submission", cvSubmissionId: "s1" });
    expect(packSource(booking(1), link({}), "interview")).toEqual({ kind: "booking" });
    expect(packSource(booking(1), undefined, "interview")).toEqual({ kind: "booking" });
    // A travel agency booking names its contact person, never a worker: no CV is attached for it.
    expect(packSource(booking(1, { organizationName: "Example Travels", seats: 5 }), link({ phoneProfile: profile() }), "interview")).toEqual({ kind: "group" });

    const links = new Map([["b2", link({ submissions: [{ id: "s2", name: "Person 2" }] })]]);
    expect(buildPackRows([booking(1), booking(2)], links, "trade_test").rows.map((r) => r.source.kind)).toEqual(["booking", "cv_submission"]);
  });

  it("attaches documents only under the booking's name, never for the number alone", () => {
    const ravi = booking(1, { name: "Ravi Kumar" });
    const suresh = profile({ candidateId: "suresh", displayName: "Suresh", legalName: "Suresh Kumar" });
    // Ravi booked with his brother's number: Suresh's profile and CV stay out.
    expect(packSource(ravi, link({ phoneProfile: suresh, submissions: [{ id: "s-suresh", name: "Suresh Kumar" }] }), "interview")).toEqual({ kind: "booking" });
    // The newest CV sent from the number under the booking's name (case, spaces and dots aside).
    const submissions = [
      { id: "s-suresh", name: "Suresh Kumar" },
      { id: "s-ravi", name: "ravi  kumar." },
      { id: "s-ravi-old", name: "Ravi Kumar" },
    ];
    expect(packSource(ravi, link({ phoneProfile: suresh, submissions }), "interview")).toEqual({ kind: "cv_submission", cvSubmissionId: "s-ravi" });
    // The legal name counts as well as the display name.
    expect(packSource(ravi, link({ phoneProfile: profile({ displayName: "Ravi", legalName: "Ravi Kumar" }) }), "interview")).toEqual({ kind: "candidate", candidateId: "c1" });
  });

  it("prefers the account the booking was made from, under the booking's name", () => {
    const ravi = booking(1, { name: "Ravi Kumar" });
    const own = profile({ candidateId: "own", displayName: "Ravi Kumar" });
    const byNumber = profile({ candidateId: "by-number", displayName: "Ravi Kumar" });
    // Signed in with an email account (no number on it) or another number: still their own CV pack.
    expect(packSource(ravi, link({ ownProfile: own }), "interview")).toEqual({ kind: "candidate", candidateId: "own" });
    expect(packSource(ravi, link({ ownProfile: own, phoneProfile: byNumber }), "interview")).toEqual({ kind: "candidate", candidateId: "own" });
    // An agent or relative booked while signed in: their own profile is not the worker's.
    expect(packSource(ravi, link({ ownProfile: profile({ candidateId: "agent", displayName: "Agent" }), phoneProfile: byNumber }), "interview")).toEqual({ kind: "candidate", candidateId: "by-number" });
    expect(packSource(ravi, link({ ownProfile: profile({ candidateId: "agent", displayName: "Agent" }) }), "interview")).toEqual({ kind: "booking" });
  });

  it("attaches nothing of someone under 18 to an interview day's pack", () => {
    const ravi = booking(1, { name: "Ravi Kumar" });
    const cv = { id: "s1", name: "Ravi Kumar" };
    const minor = link({ phoneProfile: profile({ displayName: "Ravi Kumar", isMinor: true }), submissions: [cv] });
    expect(packSource(ravi, minor, "interview")).toEqual({ kind: "booking" });
    // Trade tests and training are Venkat Sai's own panels.
    expect(packSource(ravi, minor, "trade_test")).toEqual({ kind: "candidate", candidateId: "c1" });
    expect(packSource(ravi, minor, "training")).toEqual({ kind: "candidate", candidateId: "c1" });
    // A minor's number or account, under another name: the CV sent from it may still be the minor's.
    const minorsNumber = link({ phoneProfile: profile({ displayName: "Kiran", isMinor: true }), submissions: [cv] });
    expect(packSource(ravi, minorsNumber, "interview")).toEqual({ kind: "booking" });
    expect(packSource(ravi, link({ ownProfile: profile({ displayName: "Kiran", isMinor: true }), submissions: [cv] }), "interview")).toEqual({ kind: "booking" });
    expect(packSource(ravi, minorsNumber, "trade_test")).toEqual({ kind: "cv_submission", cvSubmissionId: "s1" });
    // An adult's own profile under the booking's name decides, whoever else uses the number.
    const adult = link({ ownProfile: profile({ candidateId: "own", displayName: "Ravi Kumar" }), phoneProfile: profile({ displayName: "Kiran", isMinor: true }) });
    expect(packSource(ravi, adult, "interview")).toEqual({ kind: "candidate", candidateId: "own" });

    const rows = buildPackRows([ravi], new Map([["b1", minor]]), "interview").rows;
    expect(rows.map((r) => r.source)).toEqual([{ kind: "booking" }]);
  });

  it("needs the bookings permission and the CV pack permissions", () => {
    expect(CANDIDATE_PACK_PERMISSIONS).toEqual(["recruitment.assessments", "candidates.view", "candidates.view_documents"]);
  });
});

describe("candidate pack wording", () => {
  const row = (b: PackBooking, no = 1): PackRow => ({ no, booking: b, source: { kind: "booking" } });

  it("names people and group bookings like the attendance sheet", () => {
    expect(packRowName(booking(1, { name: "Ravi Kumar" }))).toBe("Ravi Kumar");
    expect(packRowName(booking(1, { name: "Ravi Kumar", organizationName: "Example Travels", seats: 5 }))).toBe("Example Travels (contact: Ravi Kumar), 5 seats");
  });

  it("fills the table with the booking code, status and the result on interview days", () => {
    const b = booking(7, { name: "Ravi Kumar", status: "attended", outcome: "selected" });
    expect(packTableCells(row(b, 2), true)).toEqual(["2", "VSG-BKG-000007", "Ravi Kumar", "Pipe welder 6G", "Attended", "Selected"]);
    expect(packTableCells(row(booking(8, { status: "no_show" })), true)).toEqual(["1", "VSG-BKG-000008", "Person 8", "Pipe welder 6G", "Did not come", "-"]);
    expect(packTableCells(row(b), false)).toHaveLength(5);
  });

  it("summarises a booking without documents from the booking alone, never with contact details", async () => {
    const withContact = { ...booking(7, { name: "Ravi Kumar", status: "attended", outcome: "waitlisted" }), phone: "+919876543210", email: "ravi@example.com" };
    const person = packSummary(row(withContact, 3));
    expect(person).toEqual({
      heading: "3. Ravi Kumar",
      details: [
        { label: "Trade", value: "Pipe welder 6G" },
        { label: "Booking code", value: "VSG-BKG-000007" },
        { label: "Booking status", value: "Attended" },
        { label: "Result", value: "Waiting list" },
      ],
      note: "No CV is attached for this person.",
    });
    expect(JSON.stringify(person)).not.toMatch(/9876543210|example\.com/);

    const group = packSummary(row(booking(9, { name: "Ravi Kumar", organizationName: "Example Travels", seats: 5 }), 4));
    expect(group.heading).toBe("4. Example Travels");
    expect(group.details.slice(0, 4)).toEqual([
      { label: "Company / agency", value: "Example Travels" },
      { label: "Contact person", value: "Ravi Kumar" },
      { label: "Seats booked", value: "5" },
      { label: "Trade", value: "Pipe welder 6G" },
    ]);
    expect(group.details.map((d) => d.label)).not.toContain("Result");
    expect(group.note).toBe("Group booking: the workers' names and CVs were not given with the booking.");

    const pdf = await PDFDocument.load(await renderPackSummary(row(booking(10, { name: "వెంకట రమణ" }), 5)));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe("5. వెంకట రమణ");
  });

  it("names the file after the kind of date, its code and its day", () => {
    expect(packFilename(slot)).toBe("interview-pack-vsg-slt-000123-2026-12-05.pdf");
    expect(packFilename({ ...slot, kind: "trade_test" })).toBe("trade-test-pack-vsg-slt-000123-2026-12-05.pdf");
    expect(packFilename({ ...slot, kind: "training" })).toBe("training-pack-vsg-slt-000123-2026-12-05.pdf");
  });

  it("puts the interview day's employer, country, date and time on the cover", () => {
    const rows = buildPackRows([booking(1), booking(2)], noLinks, slot.kind).rows;
    const model = packCoverModel({ slot, courseTitle: null, rows, total: 2, now: new Date("2026-12-03T08:35:00Z") });
    expect(model.heading).toBe("Interview day candidate pack");
    expect(model.title).toBe("Interviews for welders and fitters");
    expect(model.details).toEqual([
      { label: "Trade", value: "Pipe welder 6G" },
      { label: "Employer", value: "Example Contracting" },
      { label: "Country of the jobs", value: "Saudi Arabia" },
      { label: "Date", value: "Saturday, 5 December 2026" },
      { label: "Time", value: "9:30 am to 1:00 pm" },
      { label: "Venue", value: "Venkat Sai testing centre, Autonagar, Visakhapatnam" },
      { label: "Reference", value: "VSG-SLT-000123" },
      { label: "People in this pack", value: "2" },
    ]);
    expect(model.showResult).toBe(true);
    expect(model.footer).toEqual({ left: "Confidential - prepared by Venkat Sai Global for the interview panel", right: "Generated Thursday, 3 December 2026, 2:05 pm (India time)" });
  });

  it("keeps employer details off other kinds of dates and says when the pack is capped", () => {
    const testDay = { ...slot, kind: "trade_test" as const, endTime: null };
    const rows = buildPackRows(Array.from({ length: 130 }, (_, i) => booking(i + 1)), noLinks, testDay.kind).rows;
    const model = packCoverModel({ slot: testDay, courseTitle: null, rows, total: 130, now: new Date("2026-12-03T08:35:00Z") });
    expect(model.heading).toBe("Trade test candidate pack");
    expect(model.details.map((d) => d.label)).not.toContain("Employer");
    expect(model.details.map((d) => d.label)).not.toContain("Country of the jobs");
    expect(model.details).toContainEqual({ label: "Time", value: "9:30 am" });
    expect(model.details).toContainEqual({ label: "People in this pack", value: "100 of the 130 people booked (at most 100 in one pack)" });
    expect(model.showResult).toBe(false);
    expect(model.footer.left).toBe("Confidential - prepared by Venkat Sai Global for the trade test panel");

    const training = packCoverModel({ slot: { ...slot, kind: "training" }, courseTitle: "Scaffolding basics", rows: rows.slice(0, 1), total: 1, now: new Date() });
    expect(training.details).toContainEqual({ label: "Course", value: "Scaffolding basics" });
  });
});

describe("candidate pack cover", () => {
  it("fits as many rows on a page as there is room for, at least one", () => {
    expect(paginateRows([10, 10, 10, 10], 25, 20)).toEqual([[0, 1], [2, 3]]);
    expect(paginateRows([50, 5], 20, 30)).toEqual([[0], [1]]);
    expect(paginateRows([], 100, 100)).toEqual([[]]);
  });

  async function documentsOf(pages: number): Promise<PDFDocument> {
    const doc = await PDFDocument.create();
    for (let i = 0; i < pages; i++) doc.addPage([300, 400]);
    return doc;
  }

  it("goes in front of the people's documents and titles the PDF", async () => {
    const doc = await documentsOf(3);
    const rows = buildPackRows([booking(1, { status: "attended", outcome: "selected" }), booking(2), booking(3, { organizationName: "Example Travels", seats: 4 })], noLinks, slot.kind).rows;
    const model = packCoverModel({ slot, courseTitle: null, rows, total: 3, now: new Date("2026-12-03T08:35:00Z") });
    expect(await addPackCover(doc, model, rows, [0, 1, 2])).toBe(1);
    const saved = await PDFDocument.load(await doc.save());
    expect(saved.getPageCount()).toBe(4);
    expect(saved.getPages().map((p) => Math.round(p.getWidth()))).toEqual([595, 300, 300, 300]);
    expect(saved.getTitle()).toBe("Interview day candidate pack - Interviews for welders and fitters");
  });

  it("runs over several pages for a full pack, with names in any script", async () => {
    const doc = await documentsOf(PACK_MAX_PEOPLE);
    const bookings = Array.from({ length: PACK_MAX_PEOPLE }, (_, i) => booking(i + 1, { name: `వెంకట రమణ ${i + 1} Srinivasa Venkata Satyanarayana Murthy`, trade: "Rigger, scaffolder and general helper for shutdown work" }));
    const { rows, total } = buildPackRows(bookings, noLinks, slot.kind);
    const model = packCoverModel({ slot: { ...slot, title: "शिविर – प्रशिक्षण" }, courseTitle: null, rows, total, now: new Date() });
    const coverPages = await addPackCover(doc, model, rows, rows.map((_, i) => i));
    expect(coverPages).toBeGreaterThan(1);
    const saved = await PDFDocument.load(await doc.save());
    expect(saved.getPageCount()).toBe(coverPages + PACK_MAX_PEOPLE);
    expect(Math.round(saved.getPage(coverPages - 1).getWidth())).toBe(595);
    expect(Math.round(saved.getPage(coverPages).getWidth())).toBe(300);
  });
});
