import { describe, expect, it } from "vitest";

import { FEATURES, type FeatureKey } from "@/config/features";
import { DEFAULT_ROLES } from "@/config/permissions";
import { BOOKING_SLOT_KINDS } from "@/db/schema/bookings";
import { CV_SUBMISSION_STATUSES } from "@/db/schema/cv-submissions";
import { localDate } from "@/modules/analytics/range";
import { BOOKINGS_ADMIN_PATH } from "@/modules/bookings/schemas";
import { RETURNING_PATH } from "@/modules/returning-workers/rules";

import {
  agendaRange,
  BOOKING_KIND_TYPE,
  bookingKindsFor,
  CALENDAR_FEED_TYPES,
  CALENDAR_SOURCE_KEYS,
  CALENDAR_SOURCES,
  CALENDAR_TYPE_ITEM_LABELS,
  CALENDAR_TYPE_LABELS,
  CALENDAR_TYPES,
  calendarHref,
  cellItems,
  compareItems,
  datesWord,
  dayHeading,
  feedCapAt,
  feedRange,
  feedRenewDue,
  groupByDay,
  itemHref,
  monthGrid,
  normaliseAnchor,
  parseTypesParam,
  PASSPORT_CV_STATUSES,
  rangeTitle,
  selectedTypes,
  shiftAnchor,
  sourcesFor,
  timeLabel,
  typeListWords,
  viewRange,
  visibleSources,
  visibleTypes,
  weekRange,
} from "./rules";
import type { CalendarItem, CalendarSourceKey, CalendarType } from "./types";

const ALL_ON = new Set(Object.keys(FEATURES) as FeatureKey[]);
const DAY = 86_400_000;
const roleSet = (key: string) => new Set(DEFAULT_ROLES.find((r) => r.scope === "platform" && r.key === key)!.permissions);
const without = (...keys: FeatureKey[]) => new Set([...ALL_ON].filter((k) => !keys.includes(k)));

function item(over: Partial<CalendarItem> & Pick<CalendarItem, "type" | "date">): CalendarItem {
  return {
    key: `${over.source ?? "staff_task"}:${over.id ?? over.title ?? "x"}`,
    source: "staff_task",
    id: "x",
    href: "/admin/tasks",
    title: "Item",
    feedTitle: "Item",
    detail: null,
    location: null,
    allDay: false,
    start: null,
    end: null,
    ownTimeZone: null,
    status: null,
    ...over,
  };
}

describe("label maps and value lists", () => {
  it("cover every kind of date exactly", () => {
    expect(Object.keys(CALENDAR_TYPE_LABELS)).toEqual([...CALENDAR_TYPES]);
    expect(Object.keys(CALENDAR_TYPE_ITEM_LABELS)).toEqual([...CALENDAR_TYPES]);
  });

  it("never lets a calendar link carry help requests", () => {
    expect([...CALENDAR_FEED_TYPES]).toEqual(CALENDAR_TYPES.filter((t) => t !== "help_request"));
    expect(CALENDAR_SOURCES.help_request.inFeed).toBe(false);
    expect(CALENDAR_SOURCE_KEYS.filter((k) => k !== "help_request").every((k) => CALENDAR_SOURCES[k].inFeed)).toBe(true);
  });

  it("maps every booking slot kind to the kind of the same name", () => {
    expect(Object.keys(BOOKING_KIND_TYPE).sort()).toEqual([...BOOKING_SLOT_KINDS].sort());
    for (const kind of BOOKING_SLOT_KINDS) expect(BOOKING_KIND_TYPE[kind]).toBe(kind);
  });

  it("shows passports of CVs in process only", () => {
    for (const s of PASSPORT_CV_STATUSES) expect(CV_SUBMISSION_STATUSES).toContain(s);
    for (const s of ["received", "departed", "not_suitable", "on_hold"]) expect(PASSPORT_CV_STATUSES).not.toContain(s);
  });

  it("declares every source once, with known kinds and the owners' paths", () => {
    expect(Object.keys(CALENDAR_SOURCES)).toEqual([...CALENDAR_SOURCE_KEYS]);
    for (const key of CALENDAR_SOURCE_KEYS) for (const t of CALENDAR_SOURCES[key].types) expect(CALENDAR_TYPES).toContain(t);
    expect(CALENDAR_SOURCES.contract_end.path).toBe(RETURNING_PATH);
    expect(CALENDAR_SOURCES.booking_slot.path.startsWith(`${BOOKINGS_ADMIN_PATH}/`)).toBe(true);
  });
});

describe("who sees what", () => {
  const expected: Record<string, CalendarSourceKey[]> = {
    super_admin: [...CALENDAR_SOURCE_KEYS],
    administrator: [...CALENDAR_SOURCE_KEYS],
    operations_manager: CALENDAR_SOURCE_KEYS.filter((k) => k !== "cms_event"),
    recruiter: CALENDAR_SOURCE_KEYS.filter((k) => k !== "cms_event" && k !== "lead_follow_up"),
    content_manager: ["staff_task", "cms_event"],
    training_coordinator: ["booking_slot", "skill_assessment", "cv_departure", "cv_travel_step", "cv_passport", "staff_task"],
    support_agent: ["cv_departure", "cv_travel_step", "cv_passport", "staff_task"],
    compliance_officer: ["cv_departure", "cv_travel_step", "cv_passport", "staff_task"],
    analyst: ["interview", "skill_assessment", "mobilisation", "staff_task"],
    finance: ["staff_task"],
  };

  it("gives each default staff role the sources of the pages it can open", () => {
    const roles = DEFAULT_ROLES.filter((r) => r.scope === "platform").map((r) => r.key);
    expect(roles.sort()).toEqual(Object.keys(expected).sort());
    for (const role of roles) expect(visibleSources(roleSet(role), ALL_ON), role).toEqual(expected[role]);
  });

  it("gives everyone their own tasks at least", () => {
    expect(visibleTypes(new Set(), ALL_ON)).toEqual(["follow_up"]);
    expect(visibleTypes(roleSet("finance"), ALL_ON)).toEqual(["follow_up"]);
    // Interview days at the office are booking slots, so they come with /admin/bookings.
    expect(visibleTypes(roleSet("training_coordinator"), ALL_ON)).toEqual(["interview", "trade_test", "training", "travel", "passport", "follow_up"]);
  });

  it("drops the sources of switched-off features only", () => {
    const admin = roleSet("super_admin");
    const papersOff = visibleSources(admin, without("ops.employer_papers"));
    expect(papersOff).not.toContain("employer_paper");
    expect(papersOff).toContain("requirement_joining");
    expect(visibleTypes(admin, without("ops.employer_papers"))).toContain("requirement");
    expect(visibleSources(admin, without("ops.returning_workers"))).not.toContain("contract_end");
    expect(visibleTypes(admin, without("ops.returning_workers"))).not.toContain("contract_end");
    expect(visibleSources(admin, without("content.events"))).not.toContain("cms_event");
    // Booking slots and help requests keep their Command Centre pages while the public switches are off.
    expect(visibleSources(admin, without("site.bookings", "ops.help_requests"))).toEqual([...CALENDAR_SOURCE_KEYS]);
  });
});

describe("kinds in the URL", () => {
  it("parses a comma list, dropping unknown and repeated words", () => {
    expect(parseTypesParam("interview,travel")).toEqual(["interview", "travel"]);
    expect(parseTypesParam("travel,interview")).toEqual(["interview", "travel"]);
    expect(parseTypesParam("x,interview,interview")).toEqual(["interview"]);
    expect(parseTypesParam("x")).toBeNull();
    expect(parseTypesParam("")).toBeNull();
    expect(parseTypesParam(undefined)).toBeNull();
  });

  it("keeps the requested kinds the person can see, else all of them", () => {
    const visible: CalendarType[] = ["interview", "travel", "follow_up"];
    expect(selectedTypes(["travel", "event"], visible)).toEqual(["travel"]);
    expect(selectedTypes(["event"], visible)).toEqual(visible);
    expect(selectedTypes(null, visible)).toEqual(visible);
  });

  it("runs only the sources of the selected kinds", () => {
    expect(sourcesFor(["trade_test"], [...CALENDAR_SOURCE_KEYS])).toEqual(["booking_slot", "skill_assessment"]);
    expect(sourcesFor(["follow_up"], ["staff_task", "cms_event"])).toEqual(["staff_task"]);
    expect(bookingKindsFor(["interview", "travel"])).toEqual(["interview"]);
    expect(bookingKindsFor(["travel"])).toEqual([]);
  });

  it("builds item links from the source's own path", () => {
    const id = "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30";
    expect(itemHref("booking_slot", { id })).toBe(`/admin/bookings/${id}`);
    expect(itemHref("cms_event", { id, collection: "events" })).toBe(`/admin/content/events/${id}`);
    expect(itemHref("contract_end", { query: { tab: "coming", q: "VSG-CV-000456" } })).toBe("/admin/returning-workers?tab=coming&q=VSG-CV-000456");
    expect(itemHref("staff_task", { query: { task: id, other: "x" } })).toBe(`/admin/tasks?task=${id}`);
  });
});

describe("ranges", () => {
  it("builds Monday-first month grids of 4 to 6 weeks", () => {
    const december = monthGrid("2026-12-15");
    expect(december).toMatchObject({ from: "2026-11-30", to: "2027-01-03", month: "2026-12" });
    expect(december.weeks).toHaveLength(5);
    expect(december.weeks.every((w) => w.length === 7)).toBe(true);

    const february = monthGrid("2027-02-10");
    expect(february).toMatchObject({ from: "2027-02-01", to: "2027-02-28" });
    expect(february.weeks).toHaveLength(4);

    const march = monthGrid("2026-03-01");
    expect(march.weeks).toHaveLength(6);
    expect(march.from).toBe("2026-02-23");

    const leap = monthGrid("2028-02-01").weeks.flat().filter((d) => d.startsWith("2028-02"));
    expect(leap).toHaveLength(29);
  });

  it("gives Monday-to-Sunday weeks and 30-day agendas", () => {
    expect(weekRange("2026-12-13")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(weekRange("2026-12-07")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(agendaRange("2026-12-11")).toEqual({ from: "2026-12-11", to: "2027-01-09" });
    expect(viewRange("month", "2026-12-01")).toEqual({ from: "2026-11-30", to: "2027-01-03", month: "2026-12" });
  });

  it("moves by a month, 7 days or 30 days", () => {
    expect(normaliseAnchor("month", "2027-01-31")).toBe("2027-01-01");
    expect(normaliseAnchor("week", "2027-01-31")).toBe("2027-01-31");
    expect(shiftAnchor("month", "2027-01-31", 1)).toBe("2027-02-01");
    expect(shiftAnchor("month", "2026-12-01", -1)).toBe("2026-11-01");
    expect(shiftAnchor("month", "2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftAnchor("week", "2026-12-11", 1)).toBe("2026-12-18");
    expect(shiftAnchor("week", "2026-12-11", -1)).toBe("2026-12-04");
    expect(shiftAnchor("agenda", "2026-12-11", 1)).toBe("2027-01-10");
    expect(shiftAnchor("agenda", "2026-12-11", -1)).toBe("2026-11-11");
  });

  it("titles each view in plain words", () => {
    expect(rangeTitle("month", viewRange("month", "2026-12-01"))).toBe("December 2026");
    expect(rangeTitle("week", weekRange("2026-12-09"))).toBe("7 to 13 December 2026");
    expect(rangeTitle("week", weekRange("2026-12-02"))).toBe("30 November to 6 December 2026");
    expect(rangeTitle("week", weekRange("2026-12-30"))).toBe("28 December 2026 to 3 January 2027");
    expect(rangeTitle("agenda", agendaRange("2026-12-11"))).toBe("11 December 2026 to 9 January 2027");
    expect(dayHeading("2026-12-15")).toBe("Tuesday 15 December 2026");
    expect(dayHeading("2026-12-15", false)).toBe("Tuesday 15 December");
  });

  it("leaves the defaults out of calendar links", () => {
    const today = "2026-12-11";
    expect(calendarHref({ view: "month", date: null, types: null, today })).toBe("/admin/calendar");
    expect(calendarHref({ view: "month", date: "2026-12-01", today })).toBe("/admin/calendar");
    expect(calendarHref({ view: "month", date: "2027-01-01", today })).toBe("/admin/calendar?date=2027-01-01");
    expect(calendarHref({ view: "week", date: today, today })).toBe("/admin/calendar?view=week");
    expect(calendarHref({ view: "agenda", date: "2026-12-15", types: ["interview", "travel"], today })).toBe("/admin/calendar?view=agenda&date=2026-12-15&types=interview,travel");
  });
});

describe("items", () => {
  it("orders all-day first, then time, then kind, then title", () => {
    const at = (iso: string) => new Date(iso);
    const list = [
      item({ type: "event", date: "2026-12-15", start: at("2026-12-15T05:00:00Z"), title: "B", id: "1" }),
      item({ type: "interview", date: "2026-12-15", start: at("2026-12-15T05:00:00Z"), title: "C", id: "2" }),
      item({ type: "passport", date: "2026-12-15", allDay: true, title: "Z", id: "3" }),
      item({ type: "interview", date: "2026-12-15", start: at("2026-12-15T04:00:00Z"), title: "D", id: "4" }),
      item({ type: "interview", date: "2026-12-14", start: at("2026-12-14T09:00:00Z"), title: "E", id: "5" }),
      item({ type: "interview", date: "2026-12-15", start: at("2026-12-15T05:00:00Z"), title: "A", id: "6" }),
    ];
    expect([...list].sort(compareItems).map((i) => i.title)).toEqual(["E", "Z", "D", "A", "C", "B"]);
  });

  it("puts a timed item on the viewer's own day", () => {
    const start = new Date("2026-12-14T20:00:00Z");
    const kolkata = groupByDay([item({ type: "interview", start, date: localDate(start, "Asia/Kolkata") })]);
    const london = groupByDay([item({ type: "interview", start, date: localDate(start, "Europe/London") })]);
    expect([...kolkata.keys()]).toEqual(["2026-12-15"]);
    expect([...london.keys()]).toEqual(["2026-12-14"]);
    const days = groupByDay([item({ type: "travel", date: "2026-12-16", allDay: true }), item({ type: "travel", date: "2026-12-15", allDay: true })]);
    expect([...days.keys()]).toEqual(["2026-12-15", "2026-12-16"]);
  });

  it("says the time in the viewer's zone, and the item's own zone when it differs", () => {
    const start = new Date("2026-12-15T04:00:00Z");
    expect(timeLabel({ allDay: true, start: null, ownTimeZone: null }, "Asia/Kolkata")).toBe("All day");
    expect(timeLabel({ allDay: false, start, ownTimeZone: null }, "Asia/Kolkata")).toBe("9:30 am");
    expect(timeLabel({ allDay: false, start, ownTimeZone: "Asia/Kolkata" }, "Asia/Kolkata")).toBe("9:30 am");
    expect(timeLabel({ allDay: false, start, ownTimeZone: "Asia/Dubai" }, "Asia/Kolkata")).toBe("9:30 am (8:00 am Asia/Dubai)");
    expect(timeLabel({ allDay: false, start: new Date("2026-12-15T12:30:00Z"), ownTimeZone: null }, "UTC")).toBe("12:30 pm");
  });

  it("shows three items in a month cell and counts the rest", () => {
    expect(cellItems([1, 2, 3, 4, 5], 3)).toEqual({ shown: [1, 2, 3], more: 2 });
    expect(cellItems([1, 2], 3)).toEqual({ shown: [1, 2], more: 0 });
  });

  it("words counts and kinds for notices", () => {
    expect(datesWord(0)).toBe("no dates");
    expect(datesWord(1)).toBe("1 date");
    expect(datesWord(4)).toBe("4 dates");
    expect(typeListWords(["travel"])).toBe("travel");
    expect(typeListWords(["travel", "interview", "passport"])).toBe("interviews, travel and passport expiries");
  });
});

describe("calendar link lifetime", () => {
  const issued = new Date("2026-01-10T08:00:00Z");

  it("works for 365 days and asks for a new link in the last 14", () => {
    const cap = feedCapAt(issued);
    expect(cap.getTime() - issued.getTime()).toBe(365 * DAY);
    expect(feedRenewDue(cap, new Date(cap.getTime() - 15 * DAY))).toBe(false);
    expect(feedRenewDue(cap, new Date(cap.getTime() - 14 * DAY))).toBe(true);
  });

  it("covers 30 days back to 180 days ahead", () => {
    expect(feedRange("2026-12-11")).toEqual({ from: "2026-11-11", to: "2027-06-09" });
  });
});
