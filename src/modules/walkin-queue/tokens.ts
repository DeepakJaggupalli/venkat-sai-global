import "server-only";

import { absoluteUrl, env } from "@/lib/env";
import { signTokenWith, verifyTokenWith } from "@/lib/signed-token";

import { linkEndsAt } from "./rules";
import type { QueueLinkKind } from "./schemas";

/**
 * Signed links of the token queue (src/lib/signed-token: HMAC, purpose-bound, timing-safe), as office-calendar and
 * employer-shortlists do:
 *  - display (waiting-room screen) and door (QR poster): subject = the queue day's id, version = the day's
 *    displayLinkVersion / doorLinkVersion (New link adds one, so every older copy stops), ending with the day's date;
 *  - ticket (the person's own page): subject = the token's id, ending with the day's date.
 * The tokens are deterministic for (subject, date, version), so the desk shows the same link on every visit. The
 * database decides the rest (version, door open, day open, switches). Tokens are bearer secrets: never log, audit or
 * notify them.
 */

export const QUEUE_LINK_PURPOSES = {
  display: "walkin-queue-display",
  door: "walkin-queue-door",
  ticket: "walkin-queue-ticket",
} as const;

export const DISPLAY_PATH_PREFIX = "/queue-display/";
export const DOOR_PATH_PREFIX = "/queue/";
export const TICKET_PATH_PREFIX = "/queue/ticket/";
export const DISPLAY_API_PREFIX = "/api/v1/queue/display/";
export const TICKET_API_PREFIX = "/api/v1/queue/ticket/";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QueueLinkClaims = { dayId: string; version: number };

/** Pure (tests): the display or door link token of a day. */
export function issueQueueLinkWith(secret: string, kind: QueueLinkKind, dayId: string, date: string, version: number): string {
  return signTokenWith(secret, QUEUE_LINK_PURPOSES[kind], dayId, linkEndsAt(date), version);
}

/** Pure: the day a display or door link is for, or null (malformed, forged, another purpose, not a row id, ended). */
export function readQueueLinkWith(secret: string, kind: QueueLinkKind, raw: string | null | undefined, now: Date = new Date()): QueueLinkClaims | null {
  const claims = verifyTokenWith(secret, raw, QUEUE_LINK_PURPOSES[kind], now);
  if (!claims || !UUID.test(claims.subject) || !Number.isInteger(claims.version) || claims.version < 1) return null;
  return { dayId: claims.subject.toLowerCase(), version: claims.version };
}

/** Pure (tests): the ticket link token of one queue token. */
export function issueTicketTokenWith(secret: string, tokenId: string, date: string): string {
  return signTokenWith(secret, QUEUE_LINK_PURPOSES.ticket, tokenId, linkEndsAt(date));
}

/** Pure: the queue token a ticket link is for, or null. */
export function readTicketTokenWith(secret: string, raw: string | null | undefined, now: Date = new Date()): { tokenId: string } | null {
  const claims = verifyTokenWith(secret, raw, QUEUE_LINK_PURPOSES.ticket, now);
  if (!claims || !UUID.test(claims.subject)) return null;
  return { tokenId: claims.subject.toLowerCase() };
}

export function queueLinkPath(kind: QueueLinkKind, token: string): string {
  return `${kind === "display" ? DISPLAY_PATH_PREFIX : DOOR_PATH_PREFIX}${encodeURIComponent(token)}`;
}

export function ticketPath(token: string): string {
  return `${TICKET_PATH_PREFIX}${encodeURIComponent(token)}`;
}

export function issueQueueLink(kind: QueueLinkKind, dayId: string, date: string, version: number): string {
  return issueQueueLinkWith(env().SESSION_SECRET, kind, dayId, date, version);
}

export function readQueueLink(kind: QueueLinkKind, raw: string | null | undefined, now: Date = new Date()): QueueLinkClaims | null {
  return readQueueLinkWith(env().SESSION_SECRET, kind, raw, now);
}

export function issueTicketToken(tokenId: string, date: string): string {
  return issueTicketTokenWith(env().SESSION_SECRET, tokenId, date);
}

export function readTicketToken(raw: string | null | undefined, now: Date = new Date()): { tokenId: string } | null {
  return readTicketTokenWith(env().SESSION_SECRET, raw, now);
}

/** Full https link of a day's display or door page (copy, open, QR poster). */
export function queueLinkUrl(kind: QueueLinkKind, day: { id: string; date: string; displayLinkVersion: number; doorLinkVersion: number }): string {
  const version = kind === "display" ? day.displayLinkVersion : day.doorLinkVersion;
  return absoluteUrl(queueLinkPath(kind, issueQueueLink(kind, day.id, day.date, version)));
}
