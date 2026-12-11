import { describe, expect, it } from "vitest";

import { buildCalendarFeed, type FeedItem } from "./ics";

const NOW = new Date("2026-12-11T06:30:00.000Z");
const APP = "https://venkatsai.example/";

function feedItem(over: Partial<FeedItem>): FeedItem {
  return {
    source: "cv_passport",
    id: "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30",
    type: "passport",
    href: "/admin/cv-submissions/0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30",
    feedTitle: "Passport expires: CV VSG-CV-000456",
    location: null,
    allDay: true,
    date: "2026-12-15",
    start: null,
    end: null,
    ...over,
  };
}

const unfold = (ics: string) => ics.replace(/\r\n /g, "");

describe("buildCalendarFeed", () => {
  it("is a valid calendar with CRLF line ends", () => {
    const ics = buildCalendarFeed({ items: [feedItem({})], now: NOW, appUrl: APP });
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("END:VCALENDAR\r\n");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("X-WR-CALNAME:Venkat Sai office calendar");
    expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT4H");
    expect(ics).toContain("DTSTAMP:20261211T063000Z");
  });

  it("writes all-day items as dates that never block free time", () => {
    const ics = unfold(buildCalendarFeed({ items: [feedItem({})], now: NOW, appUrl: APP }));
    expect(ics).toContain("DTSTART;VALUE=DATE:20261215\r\nDTEND;VALUE=DATE:20261216\r\nTRANSP:TRANSPARENT");
    const yearEnd = buildCalendarFeed({ items: [feedItem({ date: "2026-12-31" })], now: NOW, appUrl: APP });
    expect(yearEnd).toContain("DTEND;VALUE=DATE:20270101");
    const monthEnd = buildCalendarFeed({ items: [feedItem({ date: "2027-02-28" })], now: NOW, appUrl: APP });
    expect(monthEnd).toContain("DTEND;VALUE=DATE:20270301");
  });

  it("writes timed items in UTC, an hour long when they have no end", () => {
    const start = new Date("2026-12-15T04:00:00Z");
    const noEnd = buildCalendarFeed({ items: [feedItem({ source: "interview", type: "interview", allDay: false, start })], now: NOW, appUrl: APP });
    expect(noEnd).toContain("DTSTART:20261215T040000Z\r\nDTEND:20261215T050000Z\r\nTRANSP:OPAQUE");
    const withEnd = buildCalendarFeed({ items: [feedItem({ source: "interview", type: "interview", allDay: false, start, end: new Date("2026-12-15T06:30:00Z") })], now: NOW, appUrl: APP });
    expect(withEnd).toContain("DTEND:20261215T063000Z");
  });

  it("keeps the same UID across reads and links to the Command Centre", () => {
    const a = unfold(buildCalendarFeed({ items: [feedItem({})], now: NOW, appUrl: APP }));
    const b = unfold(buildCalendarFeed({ items: [feedItem({})], now: new Date("2026-12-12T00:00:00Z"), appUrl: APP }));
    const uid = (s: string) => /UID:([^\r]+)/.exec(s)?.[1];
    expect(uid(a)).toBe("cv_passport-0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30@venkatsaiglobal");
    expect(uid(b)).toBe(uid(a));
    expect(a).toContain("URL:https://venkatsai.example/admin/cv-submissions/0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30");
    expect(a).toContain("CATEGORIES:Passport expiry");
    expect(a).toContain("DESCRIPTION:Passport expiry. Open in the Command Centre: https://venkatsai.example/admin/cv-submissions/");
    expect(a).not.toContain("LOCATION:");
  });

  it("escapes text values and folds long lines without splitting a character", () => {
    const ics = buildCalendarFeed({ items: [feedItem({ feedTitle: "A, B; C\\D\nE", location: "Office, Gajuwaka" })], now: NOW, appUrl: APP });
    expect(ics).toContain("SUMMARY:A\\, B\\; C\\\\D\\nE");
    expect(ics).toContain("LOCATION:Office\\, Gajuwaka");

    const telugu = "వెంకట సాయి వెల్డింగ్ వర్క్స్ ట్రేడ్ టెస్ట్ కేంద్రం విశాఖపట్నం ".repeat(3);
    const long = buildCalendarFeed({ items: [feedItem({ feedTitle: telugu })], now: NOW, appUrl: APP });
    for (const line of long.split("\r\n")) expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    expect(unfold(long)).toContain(`SUMMARY:${telugu}`);
    expect(long).not.toContain("�");
  });

  it("never writes the web-only title or detail", () => {
    const item = { ...feedItem({}), title: "Ramesh Kumar +919876543210", detail: "Ramesh Kumar +919876543210" };
    const ics = unfold(buildCalendarFeed({ items: [item], now: NOW, appUrl: APP }));
    expect(ics).not.toContain("Ramesh");
    expect(ics).not.toContain("9876543210");
    expect(ics).toContain("SUMMARY:Passport expires: CV VSG-CV-000456");
  });

  it("adds the renew notice only when asked", () => {
    expect(buildCalendarFeed({ items: [], now: NOW, appUrl: APP })).not.toContain("feed-renew");
    const ics = unfold(
      buildCalendarFeed({ items: [], now: NOW, appUrl: APP, renewNotice: { date: "2026-12-11", stopsOn: "Thursday 24 December 2026", url: "https://venkatsai.example/admin/calendar/link" } }),
    );
    expect(ics).toContain("UID:feed-renew-2026-12-11@venkatsaiglobal");
    expect(ics).toContain("SUMMARY:Your office calendar link stops on Thursday 24 December 2026. Make a new one");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261211");
    expect(ics).toContain("URL:https://venkatsai.example/admin/calendar/link");
  });

  it("is still a valid calendar with no items", () => {
    const ics = buildCalendarFeed({ items: [], now: NOW, appUrl: APP });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).not.toContain("BEGIN:VEVENT");
  });
});
