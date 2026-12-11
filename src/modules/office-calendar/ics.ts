/**
 * The calendar link's content (RFC 5545 iCalendar, client-safe and pure). Built only from each item's `feedTitle`,
 * kind, times, `location` and link: it never reads `title` or `detail` (the web-only fields that may name a person), so
 * a name can never reach Google, Microsoft or Apple through it. CRLF line ends and 75-octet folding come from the
 * bookings module's helpers.
 */
import { foldIcsLine, icsEscape } from "@/modules/bookings/rules";

import { CALENDAR_TYPE_ITEM_LABELS, DEFAULT_DURATION_MINUTES } from "./rules";
import type { CalendarItem } from "./types";

export type FeedItem = Pick<CalendarItem, "source" | "id" | "type" | "href" | "feedTitle" | "location" | "allDay" | "date" | "start" | "end">;

const UID_DOMAIN = "venkatsaiglobal";

function utcStamp(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function dateValue(date: string): string {
  return date.replace(/-/g, "");
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function absolute(appUrl: string, href: string): string {
  return `${appUrl.replace(/\/+$/, "")}${href.startsWith("/") ? href : `/${href}`}`;
}

function allDayLines(date: string): string[] {
  return [`DTSTART;VALUE=DATE:${dateValue(date)}`, `DTEND;VALUE=DATE:${dateValue(nextDay(date))}`, "TRANSP:TRANSPARENT"];
}

function eventLines(item: FeedItem, stamp: string, appUrl: string): string[] {
  const url = absolute(appUrl, item.href);
  const kind = CALENDAR_TYPE_ITEM_LABELS[item.type];
  let when: string[];
  if (item.allDay || !item.start) {
    when = allDayLines(item.date);
  } else {
    const end = item.end && item.end > item.start ? item.end : new Date(item.start.getTime() + DEFAULT_DURATION_MINUTES * 60_000);
    // All-day items never block free/busy; timed ones do.
    when = [`DTSTART:${utcStamp(item.start)}`, `DTEND:${utcStamp(end)}`, "TRANSP:OPAQUE"];
  }
  return [
    "BEGIN:VEVENT",
    // Stable across reads, so calendar apps update an item in place.
    `UID:${item.source}-${item.id}@${UID_DOMAIN}`,
    `DTSTAMP:${stamp}`,
    ...when,
    `SUMMARY:${icsEscape(item.feedTitle)}`,
    `CATEGORIES:${icsEscape(kind)}`,
    ...(item.location ? [`LOCATION:${icsEscape(item.location)}`] : []),
    `DESCRIPTION:${icsEscape(`${kind}. Open in the Command Centre: ${url}`)}`,
    `URL:${url}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
  ];
}

/** The whole calendar. `renewNotice` adds one all-day "make a new link" item (the link's last days). */
export function buildCalendarFeed(input: { items: readonly FeedItem[]; now: Date; appUrl: string; renewNotice?: { date: string; stopsOn: string; url: string } }): string {
  const stamp = utcStamp(input.now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Venkat Sai Global//Office calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Venkat Sai office calendar",
    `X-WR-CALDESC:${icsEscape("Dates from the Venkat Sai Command Centre. Open an item for the details.")}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT4H",
    "X-PUBLISHED-TTL:PT4H",
    ...input.items.flatMap((item) => eventLines(item, stamp, input.appUrl)),
  ];
  if (input.renewNotice) {
    const notice = input.renewNotice;
    lines.push(
      "BEGIN:VEVENT",
      `UID:feed-renew-${notice.date}@${UID_DOMAIN}`,
      `DTSTAMP:${stamp}`,
      ...allDayLines(notice.date),
      `SUMMARY:${icsEscape(`Your office calendar link stops on ${notice.stopsOn}. Make a new one`)}`,
      `DESCRIPTION:${icsEscape(`Make a new calendar link: ${notice.url}`)}`,
      `URL:${notice.url}`,
      "STATUS:CONFIRMED",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}
