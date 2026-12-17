/**
 * Day badges for one booking date (trade test, training seats or interview day): a card per person with the name as
 * booked, a photo or initials, trade, booking code (and token number when the token queue gave one), date, time,
 * place and a QR code that opens the staff check-in for the booking. Pure (no database, files or fonts): the route
 * handler /admin/bookings/[id]/badges authorises, loads and logs; src/server/pdf/badges.ts draws. This module picks
 * the people and their order, the photo's profile, the card words and the sheet geometry.
 */
import type { BookingSlotKind, SlotBookingStatus } from "@/db/schema/bookings";
import { slugify } from "@/lib/http";

import type { BookingPackLink } from "./queries";
import { formatSlotDate, formatTimeRange, sameName, seatsLabel } from "./rules";
import { BOOKING_KIND_LABELS } from "./schemas";

/** At most this many badges in one download (the bulk printing cap), so the PDF stays within its time limit. */
export const BADGES_MAX_PEOPLE = 100;

/** The booking fields a badge uses (a StaffBookingItem fits): never phone numbers or emails. */
export type BadgeBooking = {
  id: string;
  code: string;
  name: string;
  trade: string;
  organizationName: string | null;
  seats: number;
  status: SlotBookingStatus;
};

export type BadgeSlot = {
  code: string;
  kind: BookingSlotKind;
  title: string;
  /** YYYY-MM-DD and "HH:MM" at the venue. */
  date: string;
  startTime: string;
  endTime: string | null;
  venue: string;
};

export type BadgeCard = {
  bookingId: string;
  /** S.No among the people still booked (the attendance sheet's order). */
  no: number;
  /** The name as booked (the renderer leaves a line to write it by hand when its font cannot draw it). */
  name: string;
  /** Up to two Latin initials for the photo box, "" when the name has none (no transliteration). */
  initials: string;
  trade: string;
  /** Group booking (company or travel agency): "Sri Sai Travels, 5 seats". */
  group: string | null;
  code: string;
  /** Token number from the token queue, when one was given. */
  token: number | null;
  /** "TRADE TEST". */
  kind: string;
  title: string;
  /** "Fri 5 Dec 2026, 9:30 am to 1:00 pm". */
  when: string;
  venue: string;
};

/** Up to two initials from the Latin letters of the name ("Ravi Kumar" → "RK", "రవి" → ""). Accents are folded. */
export function badgeInitials(name: string): string {
  const letters = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .split(/[\s.]+/)
    .map((word) => /^[A-Za-z]/.exec(word)?.[0] ?? "")
    .filter(Boolean);
  const picked = letters.length > 2 ? [letters[0]!, letters[letters.length - 1]!] : letters;
  return picked.join("").toUpperCase();
}

/**
 * The People Portal profile whose photo may go on the badge: only a profile under the booking's own name (display or
 * legal name, sameName), the account the booking was made from first, never a group booking's contact person and
 * never someone under 18 (CONVENTIONS 15.6). Null otherwise: the badge shows initials.
 */
export function badgePhotoCandidateId(booking: Pick<BadgeBooking, "name" | "organizationName">, link: BookingPackLink | undefined): string | null {
  if (booking.organizationName || !link) return null;
  const profile = [link.ownProfile, link.phoneProfile].find((p) => p && (sameName(booking.name, p.displayName) || sameName(booking.name, p.legalName ?? "")));
  return profile && !profile.isMinor ? profile.candidateId : null;
}

/** "Fri 5 Dec 2026, 9:30 am to 1:00 pm" (venue clock). */
export function badgeWhen(slot: Pick<BadgeSlot, "date" | "startTime" | "endTime">): string {
  const year = slot.date.slice(0, 4);
  return `${formatSlotDate(slot.date, "short")} ${year}, ${formatTimeRange(slot.startTime, slot.endTime)}`;
}

/**
 * The cards: every booking that is not cancelled, in booking order (as on the attendance sheet), numbered from 1;
 * `only` keeps one booking (a single card). Capped at `max`; `total` counts every card that could be printed.
 */
export function buildBadgeCards(
  slot: BadgeSlot,
  bookings: readonly BadgeBooking[],
  opts: { only?: string | null; tokens?: ReadonlyMap<string, number>; max?: number } = {},
): { cards: BadgeCard[]; total: number } {
  const numbered = bookings.filter((b) => b.status !== "cancelled").map((booking, i) => ({ booking, no: i + 1 }));
  const picked = opts.only ? numbered.filter(({ booking }) => booking.id === opts.only) : numbered;
  const when = badgeWhen(slot);
  const kind = BOOKING_KIND_LABELS[slot.kind].toUpperCase();
  return {
    cards: picked.slice(0, opts.max ?? BADGES_MAX_PEOPLE).map(({ booking, no }) => ({
      bookingId: booking.id,
      no,
      name: booking.name.trim(),
      initials: badgeInitials(booking.name),
      trade: booking.trade,
      group: booking.organizationName ? `${booking.organizationName}, ${seatsLabel(booking.seats)}` : null,
      code: booking.code,
      token: opts.tokens?.get(booking.id) ?? null,
      kind,
      title: slot.title,
      when,
      venue: slot.venue,
    })),
    total: picked.length,
  };
}

const FILE_KIND = { interview: "interview", trade_test: "trade-test", training: "training" } as const satisfies Record<BookingSlotKind, string>;

/** "trade-test-badges-vsg-slt-000123-2026-12-05.pdf", or for one card "badge-vsg-bkg-000456.pdf". */
export function badgeFilename(slot: Pick<BadgeSlot, "kind" | "code" | "date">, single: BadgeCard | null): string {
  return single ? `badge-${slugify(single.code)}.pdf` : `${FILE_KIND[slot.kind]}-badges-${slugify(slot.code)}-${slugify(slot.date)}.pdf`;
}

// ---------------------------------------------------------------------------
// Geometry (PDF points, origin at the bottom left)
// ---------------------------------------------------------------------------

const MM = 72 / 25.4;

export const A4_PAGE = { width: 595.28, height: 841.89 } as const;
export const A6_PAGE = { width: 297.64, height: 419.53 } as const;
/** 90 x 65 mm: a little larger than a bank card, fits a standard badge holder. */
export const BADGE_CARD = { width: 90 * MM, height: 65 * MM } as const;
/** Space between cards on the sheet (the crop marks sit in it and in the margins). */
export const BADGE_GUTTER = 5 * MM;
export const BADGE_COLUMNS = 2;
export const BADGE_ROWS = 4;
export const BADGES_PER_SHEET = BADGE_COLUMNS * BADGE_ROWS;

export type Point = { x: number; y: number };
export type Segment = { from: Point; to: Point };

/** Bottom-left corners of the 8 cards of an A4 sheet, centred, filled left to right then top to bottom. */
export function sheetCardOrigins(): Point[] {
  const gridW = BADGE_COLUMNS * BADGE_CARD.width + (BADGE_COLUMNS - 1) * BADGE_GUTTER;
  const gridH = BADGE_ROWS * BADGE_CARD.height + (BADGE_ROWS - 1) * BADGE_GUTTER;
  const left = (A4_PAGE.width - gridW) / 2;
  const top = (A4_PAGE.height + gridH) / 2;
  const origins: Point[] = [];
  for (let row = 0; row < BADGE_ROWS; row++) {
    for (let col = 0; col < BADGE_COLUMNS; col++) {
      origins.push({ x: left + col * (BADGE_CARD.width + BADGE_GUTTER), y: top - (row + 1) * BADGE_CARD.height - row * BADGE_GUTTER });
    }
  }
  return origins;
}

/** The single card, centred on an A6 page. */
export function singleCardOrigin(): Point {
  return { x: (A6_PAGE.width - BADGE_CARD.width) / 2, y: (A6_PAGE.height - BADGE_CARD.height) / 2 };
}

/** Crop marks at the four corners of a card, outside it (gap `offset`, length `length`), for cutting with a guillotine. */
export function cropMarks(origin: Point, offset = 2, length = 8): Segment[] {
  const { width, height } = BADGE_CARD;
  const xs = [origin.x, origin.x + width];
  const ys = [origin.y, origin.y + height];
  const marks: Segment[] = [];
  for (const x of xs) {
    for (const y of ys) {
      const dx = x === origin.x ? -1 : 1;
      const dy = y === origin.y ? -1 : 1;
      marks.push({ from: { x: x + dx * offset, y }, to: { x: x + dx * (offset + length), y } });
      marks.push({ from: { x, y: y + dy * offset }, to: { x, y: y + dy * (offset + length) } });
    }
  }
  return marks;
}

/** Cards in groups of one sheet. */
export function sheetsOf<T>(cards: readonly T[]): T[][] {
  const sheets: T[][] = [];
  for (let i = 0; i < cards.length; i += BADGES_PER_SHEET) sheets.push(cards.slice(i, i + BADGES_PER_SHEET));
  return sheets;
}
