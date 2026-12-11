import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { bookingSlots, candidateProfiles, interviewScores, interviewScoreSheets, requirementRequests, slotBookings, users, walkinQueueTokens } from "@/db/schema";
import type { BookingSlotKind, BookingSlotStatus, SlotBookingOutcome, SlotBookingStatus } from "@/db/schema/bookings";
import type { InterviewScoreCriterion, InterviewScoreSource } from "@/db/schema/interview-scores";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";

import type { SheetState } from "./constants";
import { isMinorBooking, sheetLinkState, type ProfileFacts, type Scores } from "./rules";

/**
 * The model of one interview day's score sheet, shared by the staff pages, the employer's link, the Employer Portal and
 * the print pages: the day, the criteria, the link state and one entry per person on the sheet. Staff get everyone with
 * the reason a person is hidden from the employer (booking cancelled, or under 18 by the same rule as the interview-day
 * pack); `employerPeople` keeps only what the employer may see (number, name, trade, walk-in token number and the
 * scores). Phone numbers, emails, staff notes and agency names are never selected.
 */

export type SheetRow = typeof interviewScoreSheets.$inferSelect;

export type SheetSlot = {
  id: string;
  code: string;
  kind: BookingSlotKind;
  title: string;
  trade: string;
  date: string;
  startTime: string;
  endTime: string | null;
  venue: string;
  employerName: string | null;
  status: BookingSlotStatus;
  requirementId: string | null;
  createdByUserId: string | null;
};

export type SheetPerson = {
  id: string;
  number: number;
  bookingId: string;
  bookingCode: string;
  /** The account the booking was made from (data-access log subject), if any. */
  bookingUserId: string | null;
  name: string;
  trade: string;
  /** The walk-in queue token number of the day, if the person has a live token. */
  tokenNumber: number | null;
  scores: Scores;
  decision: SlotBookingOutcome | null;
  note: string | null;
  interviewerName: string | null;
  source: InterviewScoreSource | null;
  scoredAt: Date | null;
  appliedDecision: SlotBookingOutcome | null;
  appliedAt: Date | null;
  bookingStatus: SlotBookingStatus;
  bookingOutcome: SlotBookingOutcome | null;
  /** Why the employer does not see this person (null: they do). */
  hidden: "cancelled" | "minor" | null;
};

/** What the employer's pages may show about a person. */
export type EmployerPerson = Pick<SheetPerson, "id" | "number" | "name" | "trade" | "tokenNumber" | "scores" | "decision" | "note" | "interviewerName" | "scoredAt">;

export type SheetView = { sheet: SheetRow; slot: SheetSlot; criteria: InterviewScoreCriterion[]; people: SheetPerson[]; state: SheetState };

const slotColumns = {
  id: bookingSlots.id,
  code: bookingSlots.code,
  kind: bookingSlots.kind,
  title: bookingSlots.title,
  trade: bookingSlots.trade,
  date: bookingSlots.date,
  startTime: bookingSlots.startTime,
  endTime: bookingSlots.endTime,
  venue: bookingSlots.venue,
  employerName: bookingSlots.employerName,
  status: bookingSlots.status,
  requirementId: bookingSlots.requirementId,
  createdByUserId: bookingSlots.createdByUserId,
};

export type RequirementRef = { id: string; code: string; title: string; organizationId: string | null; assignedToUserId: string | null; contactPhone: string | null };

/** The requirement an interview day fills (alerts, the portal's organisation check, staff WhatsApp), or null. */
export async function loadRequirementRef(id: string | null, tx: DbOrTx = db): Promise<RequirementRef | null> {
  if (!id) return null;
  const [row] = await tx
    .select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title, organizationId: requirementRequests.organizationId, assignedToUserId: requirementRequests.assignedToUserId, contactPhone: requirementRequests.contactPhone })
    .from(requirementRequests)
    .where(eq(requirementRequests.id, id))
    .limit(1);
  return row ?? null;
}

/** One interview day (any kind; callers check it is an interview), or null. */
export async function loadSheetSlot(slotId: string, tx: DbOrTx = db): Promise<SheetSlot | null> {
  const [slot] = await tx.select(slotColumns).from(bookingSlots).where(eq(bookingSlots.id, slotId)).limit(1);
  return slot ?? null;
}

/**
 * Per booking of the slot: is the person under 18? The profile of the active account the booking was made from and
 * the one whose verified number is the booking's number, with their names (isMinorBooking decides as the pack does).
 */
async function minorBookings(slotId: string, tx: DbOrTx): Promise<Set<string>> {
  const rows = await tx
    .select({
      bookingId: slotBookings.id,
      name: slotBookings.name,
      bookedByUserId: slotBookings.userId,
      userId: users.id,
      legalName: candidateProfiles.legalName,
      displayName: users.displayName,
      isMinor: sql<boolean>`${candidateIsMinorSql}`,
    })
    .from(slotBookings)
    .innerJoin(users, and(eq(users.status, "active"), or(eq(users.id, slotBookings.userId), and(eq(users.phone, slotBookings.phone), isNotNull(users.phoneVerifiedAt)))))
    .innerJoin(candidateProfiles, and(eq(candidateProfiles.userId, users.id), isNull(candidateProfiles.deletedAt)))
    .where(and(eq(slotBookings.slotId, slotId), ne(slotBookings.status, "cancelled")));
  const byBooking = new Map<string, { name: string; own: ProfileFacts | null; phone: ProfileFacts | null }>();
  for (const r of rows) {
    const entry = byBooking.get(r.bookingId) ?? { name: r.name, own: null, phone: null };
    entry[r.userId === r.bookedByUserId ? "own" : "phone"] = { legalName: r.legalName, displayName: r.displayName, isMinor: Boolean(r.isMinor) };
    byBooking.set(r.bookingId, entry);
  }
  return new Set([...byBooking].filter(([, e]) => isMinorBooking(e.name, e.own, e.phone)).map(([id]) => id));
}

/** The live walk-in token number of each booking (the newest when there are several days' queues). */
async function tokenNumbers(bookingIds: readonly string[], tx: DbOrTx): Promise<Map<string, number>> {
  if (!bookingIds.length) return new Map();
  const rows = await tx
    .select({ bookingId: walkinQueueTokens.slotBookingId, number: walkinQueueTokens.number })
    .from(walkinQueueTokens)
    .where(and(inArray(walkinQueueTokens.slotBookingId, [...bookingIds]), ne(walkinQueueTokens.status, "cancelled")))
    .orderBy(desc(walkinQueueTokens.createdAt));
  const out = new Map<string, number>();
  for (const r of rows) if (r.bookingId && !out.has(r.bookingId)) out.set(r.bookingId, r.number);
  return out;
}

/** The sheet of a day or by id, with its people in number order; null when there is none. */
export async function loadSheetView(by: { sheetId: string } | { slotId: string }, opts: { now?: Date; tx?: DbOrTx } = {}): Promise<SheetView | null> {
  const tx = opts.tx ?? db;
  const [sheet] = await tx
    .select()
    .from(interviewScoreSheets)
    .where("sheetId" in by ? eq(interviewScoreSheets.id, by.sheetId) : eq(interviewScoreSheets.slotId, by.slotId))
    .limit(1);
  if (!sheet) return null;
  const slot = await loadSheetSlot(sheet.slotId, tx);
  if (!slot) return null;
  const rows = await tx
    .select({
      id: interviewScores.id,
      number: interviewScores.number,
      bookingId: slotBookings.id,
      bookingCode: slotBookings.code,
      bookingUserId: slotBookings.userId,
      name: slotBookings.name,
      trade: slotBookings.trade,
      scores: interviewScores.scores,
      decision: interviewScores.decision,
      note: interviewScores.note,
      interviewerName: interviewScores.interviewerName,
      source: interviewScores.source,
      scoredAt: interviewScores.scoredAt,
      appliedDecision: interviewScores.appliedDecision,
      appliedAt: interviewScores.appliedAt,
      bookingStatus: slotBookings.status,
      bookingOutcome: slotBookings.outcome,
    })
    .from(interviewScores)
    .innerJoin(slotBookings, eq(slotBookings.id, interviewScores.slotBookingId))
    .where(eq(interviewScores.sheetId, sheet.id))
    .orderBy(asc(interviewScores.number));
  const [minors, tokens] = await Promise.all([minorBookings(slot.id, tx), tokenNumbers(rows.map((r) => r.bookingId), tx)]);
  const people: SheetPerson[] = rows.map((r) => ({
    ...r,
    tokenNumber: tokens.get(r.bookingId) ?? null,
    hidden: r.bookingStatus === "cancelled" ? "cancelled" : minors.has(r.bookingId) ? "minor" : null,
  }));
  return { sheet, slot, criteria: sheet.criteria, people, state: sheetLinkState({ status: sheet.status, expiresAt: sheet.expiresAt, slotStatus: slot.status }, opts.now) };
}

/** Only the people the employer sees, with only the fields the employer may see. */
export function employerPeople(view: SheetView): EmployerPerson[] {
  return view.people
    .filter((p) => p.hidden === null)
    .map((p) => ({ id: p.id, number: p.number, name: p.name, trade: p.trade, tokenNumber: p.tokenNumber, scores: p.scores, decision: p.decision, note: p.note, interviewerName: p.interviewerName, scoredAt: p.scoredAt }));
}
