import { describe, expect, it } from "vitest";

import {
  defaultStart,
  isCalendarDay,
  isIndiaMonday,
  istMidnight,
  lastCompletedWeek,
  monthLabel,
  nextIndiaMonday,
  reportFilename,
  reportHref,
  reportParamsSchema,
  reportRange,
  weekLabel,
} from "./periods";

/** An India-time wall clock instant ("2026-12-11T10:00" IST). */
const ist = (local: string) => new Date(`${local}:00.000+05:30`);
// Friday 11 December 2026, 10:00 in India.
const NOW = ist("2026-12-11T10:00");

describe("India-time boundaries", () => {
  it("starts a day at 00:00 IST (18:30 UTC the day before)", () => {
    expect(istMidnight("2026-12-07").toISOString()).toBe("2026-12-06T18:30:00.000Z");
  });

  it("keeps Sunday 23:59 IST in the week and moves Monday 00:00 IST to the next", () => {
    const r = reportRange("week", "2026-11-30", NOW);
    const sunday = ist("2026-12-06T23:59");
    const monday = ist("2026-12-07T00:00");
    expect(sunday >= r.from && sunday < r.to).toBe(true);
    expect(monday >= r.to).toBe(true);
    expect(reportRange("week", "2026-12-07", NOW).from.getTime()).toBe(monday.getTime());
  });

  it("knows Monday in India even when it is still Sunday in UTC", () => {
    expect(isIndiaMonday(new Date("2026-12-06T19:00:00Z"))).toBe(true); // Monday 00:30 IST
    expect(isIndiaMonday(new Date("2026-12-06T18:00:00Z"))).toBe(false); // Sunday 23:30 IST
    expect(nextIndiaMonday(NOW)).toBe("2026-12-14");
  });
});

describe("reportRange", () => {
  it("defaults to the last completed Monday-to-Sunday week", () => {
    const r = reportRange("week", undefined, NOW);
    expect(r.startDay).toBe("2026-11-30");
    expect(r.endDay).toBe("2026-12-07");
    expect(r.prevStartDay).toBe("2026-11-23");
    expect(r.partial).toBe(false);
    expect(r.isDefault).toBe(true);
    expect(r.label).toBe("30 Nov to 6 Dec 2026");
    expect(r.prevLabel).toBe("the week before");
    expect(r.prevTo.getTime()).toBe(r.from.getTime());
    expect(r.prevToDay).toBe(r.startDay);
    expect(r.nextStart).toBe("2026-12-07");
    expect(lastCompletedWeek(NOW).startDay).toBe("2026-11-30");
    expect(defaultStart("month", NOW)).toBe("2026-11-01");
  });

  it("snaps a start date to its Monday or the first of its month", () => {
    expect(reportRange("week", "2026-12-03", NOW).startDay).toBe("2026-11-30");
    expect(reportRange("month", "2026-10-17", NOW).startDay).toBe("2026-10-01");
  });

  it("uses calendar month lengths, leap February and December to January", () => {
    const nov = reportRange("month", "2026-11-01", NOW);
    expect(nov.endDay).toBe("2026-12-01");
    expect(nov.prevStartDay).toBe("2026-10-01");
    expect(nov.label).toBe("November 2026");
    expect(nov.prevLabel).toBe("October 2026");
    const later = ist("2028-06-01T10:00");
    expect(reportRange("month", "2028-02-10", later).endDay).toBe("2028-03-01");
    expect(reportRange("month", "2027-02-10", later).endDay).toBe("2027-03-01");
    const jan = reportRange("month", "2027-01-01", ist("2027-03-01T10:00"));
    expect(jan.prevStartDay).toBe("2026-12-01");
    expect(jan.prevLabel).toBe("December 2026");
  });

  it("labels weeks that cross a month or a year", () => {
    expect(weekLabel("2026-12-07")).toBe("7 to 13 Dec 2026");
    expect(weekLabel("2025-12-29")).toBe("29 Dec 2025 to 4 Jan 2026");
    expect(monthLabel("2026-02-01")).toBe("February 2026");
  });

  it("shows the current period for a future start, compared with the same elapsed time", () => {
    const r = reportRange("week", "2027-05-03", NOW);
    expect(r.startDay).toBe("2026-12-07");
    expect(r.partial).toBe(true);
    expect(r.nextStart).toBeNull();
    expect(r.to.getTime()).toBe(NOW.getTime());
    expect(r.prevTo.getTime() - r.prevFrom.getTime()).toBe(NOW.getTime() - r.from.getTime());
    expect(r.toDay).toBe("2026-12-12");
    expect(r.prevToDay).toBe("2026-12-05"); // Monday to Friday of the week before
    expect(r.prevLabel).toBe("the same days of the week before");
  });

  it("cuts a longer month before to the days elapsed so far", () => {
    const r = reportRange("month", "2026-12-01", NOW);
    expect(r.partial).toBe(true);
    expect(r.prevToDay).toBe("2026-11-12");
    expect(r.prevLabel).toBe("the first 11 days of November 2026");
  });

  it("falls back to the default for dates older than 24 months or impossible", () => {
    expect(reportRange("week", "2024-01-01", NOW).startDay).toBe("2026-11-30");
    expect(reportRange("week", "2026-02-31", NOW).startDay).toBe("2026-11-30");
    const floor = reportRange("month", "2024-12-01", NOW);
    expect(floor.startDay).toBe("2024-12-01");
    expect(floor.prevStart).toBeNull();
  });
});

describe("params and links", () => {
  it("parses search params with safe fallbacks", () => {
    expect(reportParamsSchema.parse({})).toEqual({ period: "week", start: undefined });
    expect(reportParamsSchema.parse({ period: "year", start: "yesterday" })).toEqual({ period: "week", start: undefined });
    expect(reportParamsSchema.parse({ period: "month", start: "2026-11-01" })).toEqual({ period: "month", start: "2026-11-01" });
  });

  it("checks calendar days", () => {
    expect(isCalendarDay("2028-02-29")).toBe(true);
    expect(isCalendarDay("2027-02-29")).toBe(false);
  });

  it("builds links and file names", () => {
    expect(reportHref("/admin/reports/weekly", "week")).toBe("/admin/reports/weekly?period=week");
    expect(reportHref("/admin/reports/weekly/pdf", "month", "2026-11-01")).toBe("/admin/reports/weekly/pdf?period=month&start=2026-11-01");
    expect(reportFilename({ kind: "week", startDay: "2026-11-30" })).toBe("venkat-sai-report-week-2026-11-30.pdf");
    expect(reportFilename({ kind: "month", startDay: "2026-11-01" })).toBe("venkat-sai-report-month-2026-11.pdf");
  });
});
