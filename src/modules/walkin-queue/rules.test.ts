import { describe, expect, it } from "vitest";

import { QUEUE_TOKEN_STATUSES, type QueueTokenStatus } from "@/db/schema/walkin-queue";

import {
  actionsFor,
  canTransition,
  clampKeepDays,
  compareQueue,
  dateMinusDays,
  daySummary,
  displayModel,
  DISPLAY_NEXT_COUNT,
  firstNameOf,
  isFinished,
  linkEndsAt,
  median,
  nextStatus,
  parseCounters,
  peopleAhead,
  queueDateWindow,
  sameFirstName,
  ticketModel,
  TOKEN_TRANSITIONS,
  waitedMinutes,
} from "./rules";
import { TOKEN_ACTIONS } from "./schemas";

const T0 = new Date("2026-12-11T04:00:00.000Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

type Tok = { id: string; number: number; status: QueueTokenStatus; queuedAt: Date; counter: string | null; calledAt: Date | null; callCount: number };
const tok = (number: number, status: QueueTokenStatus = "waiting", extra: Partial<Tok> = {}): Tok => ({ id: `t${number}`, number, status, queuedAt: at(number), counter: null, calledAt: null, callCount: 0, ...extra });

describe("status moves", () => {
  it("allows exactly the documented moves", () => {
    const allowed = (from: QueueTokenStatus) => TOKEN_ACTIONS.filter((a) => canTransition(from, a)).sort();
    expect(allowed("waiting")).toEqual(["cancel", "skip"]);
    expect(allowed("called")).toEqual(["back_to_waiting", "call_again", "cancel", "no_show", "served", "skip"]);
    expect(allowed("skipped")).toEqual(["back_to_waiting", "cancel"]);
    expect(allowed("no_show")).toEqual(["back_to_waiting", "cancel"]);
    for (const final of ["served", "not_seen", "cancelled"] as const) expect(allowed(final), final).toEqual([]);
  });

  it("gives the right status and knows which need a finish time", () => {
    expect(nextStatus("served")).toBe("served");
    expect(nextStatus("no_show")).toBe("no_show");
    expect(nextStatus("skip")).toBe("skipped");
    expect(nextStatus("call_again")).toBe("called");
    expect(nextStatus("back_to_waiting")).toBe("waiting");
    expect(nextStatus("cancel")).toBe("cancelled");
    expect(QUEUE_TOKEN_STATUSES.filter(isFinished)).toEqual(["served", "no_show", "skipped", "not_seen", "cancelled"]);
    for (const action of TOKEN_ACTIONS) expect(TOKEN_TRANSITIONS[action].from.length).toBeGreaterThan(0);
    expect(actionsFor("called")).toEqual(["served", "no_show", "skip", "call_again", "back_to_waiting", "cancel"]);
  });
});

describe("queue order", () => {
  it("orders by queued time, then number, and counts the people ahead", () => {
    const put = tok(2, "waiting", { queuedAt: at(30) }); // put back: to the end
    const list = [tok(1, "called"), put, tok(3), tok(4), tok(5, "served")];
    expect([...list].sort(compareQueue).map((t) => t.number)).toEqual([1, 3, 4, 5, 2]);
    expect(compareQueue({ queuedAt: T0, number: 2 }, { queuedAt: T0, number: 7 })).toBeLessThan(0);
    expect(peopleAhead(list, "t3")).toBe(0);
    expect(peopleAhead(list, "t4")).toBe(1);
    expect(peopleAhead(list, "t2")).toBe(2);
    expect(peopleAhead(list, "t1")).toBe(0);
    expect(peopleAhead(list, "missing")).toBe(0);
  });
});

describe("display model", () => {
  const day = { title: "6G test day", venue: "Main office", status: "open" as const };

  it("shows the latest call per counter (newest first) and the next numbers in order", () => {
    const tokens = [
      tok(1, "called", { counter: "Desk 1", calledAt: at(10), callCount: 1 }),
      tok(2, "called", { counter: "Room A", calledAt: at(12), callCount: 2 }),
      tok(3, "served", { counter: "Desk 1", calledAt: at(5) }),
      ...Array.from({ length: 10 }, (_, i) => tok(4 + i)),
    ];
    const model = displayModel(day, tokens);
    expect(model.nowServing).toEqual([
      { number: 2, counter: "Room A", calledAt: at(12).toISOString(), callCount: 2 },
      { number: 1, counter: "Desk 1", calledAt: at(10).toISOString(), callCount: 1 },
    ]);
    expect(model.next).toHaveLength(DISPLAY_NEXT_COUNT);
    expect(model.next).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
    expect(displayModel(day, tokens, 3).next).toEqual([4, 5, 6]);
    expect(model).toMatchObject({ title: "6G test day", venue: "Main office", closed: false });
  });

  it("keeps one number per counter when two tokens are called to it", () => {
    const model = displayModel(day, [tok(1, "called", { counter: "Desk 1", calledAt: at(1) }), tok(2, "called", { counter: "Desk 1", calledAt: at(2) })]);
    expect(model.nowServing.map((n) => n.number)).toEqual([2]);
  });

  it("is empty when closed and carries nothing personal", () => {
    const tokens = [{ ...tok(1, "called", { counter: "Desk 1", calledAt: at(1) }), firstName: "Ravi", phone: "+919876543210", bookingCode: "VSG-BKG-000123" }, tok(2)];
    expect(displayModel({ ...day, status: "closed" }, tokens)).toMatchObject({ closed: true, nowServing: [], next: [] });
    const json = JSON.stringify(displayModel(day, tokens));
    expect(json).not.toMatch(/firstName|phone|bookingCode|Ravi|9876543210|VSG-BKG/);
    expect(Object.keys(displayModel(day, tokens).nowServing[0]!).sort()).toEqual(["callCount", "calledAt", "counter", "number"]);
  });
});

describe("ticket model", () => {
  it("counts the people ahead while waiting and gives the counter only while called", () => {
    const waiting = [tok(1), tok(2), tok(3)];
    expect(ticketModel({ status: "open" }, tok(3), waiting)).toEqual({ number: 3, status: "waiting", counter: null, peopleAhead: 2, closed: false });
    expect(ticketModel({ status: "open" }, tok(1), waiting).peopleAhead).toBe(0);
    expect(ticketModel({ status: "open" }, tok(3, "called", { counter: "Room A" }), waiting)).toMatchObject({ counter: "Room A", peopleAhead: 0 });
    expect(ticketModel({ status: "closed" }, tok(3, "served", { counter: "Room A" }), [])).toMatchObject({ counter: null, closed: true });
  });
});

describe("end of day", () => {
  it("counts by source and status and gives the median wait", () => {
    const row = (source: "booking" | "desk" | "door", status: QueueTokenStatus, wait: number | null) => ({ source, status, createdAt: at(0), calledAt: wait === null ? null : at(wait) });
    const summary = daySummary([row("booking", "served", 10), row("desk", "no_show", 20), row("door", "not_seen", null), row("door", "cancelled", 90), row("booking", "served", 40)]);
    expect(summary.issued).toBe(5);
    expect(summary.bySource).toEqual({ booking: 2, desk: 1, door: 2 });
    expect(summary.byStatus).toMatchObject({ served: 2, no_show: 1, not_seen: 1, cancelled: 1, waiting: 0, called: 0, skipped: 0 });
    expect(summary.medianWaitMinutes).toBe(20);
    expect(daySummary([]).medianWaitMinutes).toBeNull();
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(waitedMinutes(at(0), at(12.9))).toBe(12);
    expect(waitedMinutes(at(5), at(0))).toBe(0);
  });
});

describe("counters typed one per line", () => {
  it("trims, drops blank lines and keeps the order", () => {
    expect(parseCounters("  Desk 1 \n\n Room   A\r\nTest bay 2\n")).toEqual({ counters: ["Desk 1", "Room A", "Test bay 2"] });
  });

  it("refuses none, too many, too long and duplicates ignoring case", () => {
    expect(parseCounters(" \n ")).toHaveProperty("error");
    expect(parseCounters(Array.from({ length: 13 }, (_, i) => `Desk ${i + 1}`).join("\n"))).toHaveProperty("error");
    expect(parseCounters(Array.from({ length: 12 }, (_, i) => `Desk ${i + 1}`).join("\n"))).toHaveProperty("counters");
    expect(parseCounters("x".repeat(31))).toHaveProperty("error");
    expect(parseCounters("x".repeat(30))).toEqual({ counters: ["x".repeat(30)] });
    expect(parseCounters("Desk 1\ndesk 1")).toEqual({ error: '"desk 1" is listed twice' });
  });
});

describe("dates, links and settings", () => {
  it("ends links at 23:59:59 India time of the queue's date", () => {
    expect(linkEndsAt("2026-12-11").toISOString()).toBe("2026-12-11T18:29:59.000Z");
    expect(dateMinusDays("2026-03-01", 1)).toBe("2026-02-28");
  });

  it("opens queues from today (venue time) up to 60 days ahead", () => {
    // 20:00 UTC on 10 December is already 11 December in India.
    expect(queueDateWindow(new Date("2026-12-10T20:00:00.000Z"))).toEqual({ min: "2026-12-11", max: "2027-02-09" });
  });

  it("clamps the keep days setting", () => {
    expect(clampKeepDays(30)).toBe(30);
    expect(clampKeepDays(0)).toBe(1);
    expect(clampKeepDays(1000)).toBe(365);
    expect(clampKeepDays("7")).toBe(7);
    expect(clampKeepDays("x")).toBe(30);
    expect(clampKeepDays(null)).toBe(30);
  });
});

describe("first names", () => {
  it("keeps the first word only, at most 40 characters", () => {
    expect(firstNameOf("  Ravi   Kumar Reddy ")).toBe("Ravi");
    expect(firstNameOf("A".repeat(50))).toHaveLength(40);
    expect(firstNameOf("")).toBe("");
  });

  it("compares first names ignoring case, extra words and a trailing dot; scripts as typed", () => {
    expect(sameFirstName("ravi", "Ravi Kumar")).toBe(true);
    expect(sameFirstName("Ravi.", "RAVI")).toBe(true);
    expect(sameFirstName("Ravi", "Ravindra")).toBe(false);
    expect(sameFirstName("రవి", "రవి కుమార్")).toBe(true);
    expect(sameFirstName("रवि", "रवी")).toBe(false);
    expect(sameFirstName("", "")).toBe(false);
  });
});
