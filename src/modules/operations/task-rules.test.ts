import { describe, expect, it } from "vitest";

import { quickFollowUpSchema, staffTaskSchema, staffTaskSnoozePresetSchema, staffTaskSnoozeSchema, staffTaskUpdateSchema, taskListFiltersSchema } from "./schemas";
import {
  canEditTask,
  canSeeAllTasks,
  canSeeTask,
  followUpTitle,
  isTaskOverdue,
  nextOccurrence,
  quickFollowUpDue,
  relatedText,
  relatedTypesFor,
  snoozeAllowed,
  snoozedText,
  snoozeOptions,
  snoozePresetUntil,
  type TaskViewer,
} from "./task-rules";

const IST = "Asia/Kolkata";
const LONDON = "Europe/London";
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const at = (s: string) => new Date(s);
const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ID = "33333333-3333-4333-8333-333333333333";

function viewer(permissions: string[] = [], isSuperAdmin = false): TaskViewer {
  return { user: { id: ME }, isSuperAdmin, permissions: new Set(permissions) };
}

describe("nextOccurrence", () => {
  it("does not repeat a task without a rule", () => {
    expect(nextOccurrence(at("2026-12-10T04:30:00Z"), "none", IST, at("2026-12-10T05:00:00Z"))).toBeNull();
  });

  it("keeps the local clock time for daily and weekly repeats in India time", () => {
    const base = at("2026-12-10T04:30:00Z"); // Thursday 10:00 IST
    expect(iso(nextOccurrence(base, "daily", IST, at("2026-12-10T05:00:00Z")))).toBe("2026-12-11T04:30:00.000Z");
    expect(iso(nextOccurrence(base, "weekly", IST, at("2026-12-10T05:00:00Z")))).toBe("2026-12-17T04:30:00.000Z");
  });

  it("keeps the local clock time across a daylight saving change", () => {
    const base = at("2026-03-23T09:00:00Z"); // Monday 09:00 GMT; clocks go forward on 29 March
    expect(iso(nextOccurrence(base, "weekly", LONDON, at("2026-03-23T10:00:00Z")))).toBe("2026-03-30T08:00:00.000Z");
    expect(iso(nextOccurrence(at("2026-03-28T09:00:00Z"), "daily", LONDON, at("2026-03-28T10:00:00Z")))).toBe("2026-03-29T08:00:00.000Z");
  });

  it("goes from Saturday to Monday for Monday to Saturday repeats", () => {
    const saturday = at("2026-12-12T04:30:00Z");
    expect(iso(nextOccurrence(saturday, "mon_sat", IST, at("2026-12-12T05:00:00Z")))).toBe("2026-12-14T04:30:00.000Z");
    expect(iso(nextOccurrence(at("2026-12-11T04:30:00Z"), "mon_sat", IST, at("2026-12-11T05:00:00Z")))).toBe("2026-12-12T04:30:00.000Z");
  });

  it("moves a monthly repeat to the end of a short month without drifting when based on the first due time", () => {
    const jan31 = at("2027-01-31T04:30:00Z");
    expect(iso(nextOccurrence(jan31, "monthly", IST, at("2027-01-31T05:00:00Z")))).toBe("2027-02-28T04:30:00.000Z");
    // The second task keeps the first due time (31 January) as its base, so March is the 31st again.
    expect(iso(nextOccurrence(jan31, "monthly", IST, at("2027-02-28T05:00:00Z")))).toBe("2027-03-31T04:30:00.000Z");
    expect(iso(nextOccurrence(at("2028-01-31T04:30:00Z"), "monthly", IST, at("2028-01-31T05:00:00Z")))).toBe("2028-02-29T04:30:00.000Z");
  });

  it("skips occurrences that have already passed", () => {
    const now = at("2026-12-11T06:00:00Z");
    expect(iso(nextOccurrence(at("2026-12-01T04:30:00Z"), "daily", IST, now))).toBe("2026-12-12T04:30:00.000Z");
    expect(iso(nextOccurrence(at("2026-11-02T04:30:00Z"), "weekly", IST, now))).toBe("2026-12-14T04:30:00.000Z");
    expect(iso(nextOccurrence(at("2026-09-15T04:30:00Z"), "monthly", IST, now))).toBe("2026-12-15T04:30:00.000Z");
  });

  it("is always after the base, even when finished early", () => {
    const base = at("2026-12-20T04:30:00Z");
    expect(iso(nextOccurrence(base, "daily", IST, at("2026-12-11T06:00:00Z")))).toBe("2026-12-21T04:30:00.000Z");
  });
});

describe("snooze and follow-up times", () => {
  const friday = at("2026-12-11T06:00:00Z"); // Friday 11:30 IST

  it("offers 1 hour, tomorrow morning and next Monday morning in the zone", () => {
    const options = snoozeOptions(friday, IST, 9);
    expect(options.map((o) => [o.key, iso(o.until)])).toEqual([
      ["hour", "2026-12-11T07:00:00.000Z"],
      ["tomorrow", "2026-12-12T03:30:00.000Z"],
      ["monday", "2026-12-14T03:30:00.000Z"],
    ]);
  });

  it("goes a week ahead when it is already Monday", () => {
    const monday = snoozeOptions(at("2026-12-14T06:00:00Z"), IST, 9).find((o) => o.key === "monday");
    expect(iso(monday?.until)).toBe("2026-12-21T03:30:00.000Z");
  });

  it("works a preset out from the moment it is picked, not from when the page was loaded", () => {
    for (const o of snoozeOptions(friday, IST, 9)) expect(iso(snoozePresetUntil(o.key, friday, IST, 9))).toBe(iso(o.until));
    // A page loaded at 11:30 and clicked at 12:15: "In 1 hour" is 13:15, not 12:30.
    expect(iso(snoozePresetUntil("hour", at("2026-12-11T06:45:00Z"), IST, 9))).toBe("2026-12-11T07:45:00.000Z");
    // Loaded at 23:50 on Thursday, clicked at 00:10 on Friday: "Tomorrow morning" is Saturday 09:00, not Friday.
    expect(iso(snoozePresetUntil("tomorrow", at("2026-12-10T18:20:00Z"), IST, 9))).toBe("2026-12-11T03:30:00.000Z");
    expect(iso(snoozePresetUntil("tomorrow", at("2026-12-10T18:40:00Z"), IST, 9))).toBe("2026-12-12T03:30:00.000Z");
    // Sunday 23:50 and Monday 00:10 India time: next Monday is the 14th, then the 21st.
    expect(iso(snoozePresetUntil("monday", at("2026-12-13T18:20:00Z"), IST, 9))).toBe("2026-12-14T03:30:00.000Z");
    expect(iso(snoozePresetUntil("monday", at("2026-12-13T18:40:00Z"), IST, 9))).toBe("2026-12-21T03:30:00.000Z");
  });

  it("works out quick follow-ups at the morning hour", () => {
    expect(iso(quickFollowUpDue("tomorrow", friday, IST, 9))).toBe("2026-12-12T03:30:00.000Z");
    expect(iso(quickFollowUpDue("in_3_days", friday, IST, 10))).toBe("2026-12-14T04:30:00.000Z");
    expect(iso(quickFollowUpDue("next_week", friday, LONDON, 9))).toBe("2026-12-18T09:00:00.000Z");
  });

  it("allows a snooze only in the future and at most 90 days ahead", () => {
    expect(snoozeAllowed(at("2026-12-11T07:00:00Z"), friday)).toBe(true);
    expect(snoozeAllowed(at("2026-12-11T05:59:00Z"), friday)).toBe(false);
    expect(snoozeAllowed(friday, friday)).toBe(false);
    expect(snoozeAllowed(new Date(friday.getTime() + 90 * 86_400_000), friday)).toBe(true);
    expect(snoozeAllowed(new Date(friday.getTime() + 91 * 86_400_000), friday)).toBe(false);
  });

  it("marks only open tasks past their due time as overdue", () => {
    expect(isTaskOverdue({ status: "todo", dueAt: at("2026-12-11T05:00:00Z") }, friday)).toBe(true);
    expect(isTaskOverdue({ status: "done", dueAt: at("2026-12-11T05:00:00Z") }, friday)).toBe(false);
    expect(isTaskOverdue({ status: "in_progress", dueAt: null }, friday)).toBe(false);
    expect(snoozedText(1)).toBe("Snoozed 1 time");
    expect(snoozedText(3)).toBe("Snoozed 3 times");
  });
});

describe("who sees and changes a task", () => {
  it("gives each role the link types of the records it can open", () => {
    const recruiter = relatedTypesFor(new Set(["candidates.view", "recruitment.view", "requirements.view"]));
    expect(recruiter).toEqual(expect.arrayContaining(["cv_submission", "candidate", "application", "requirement", "interview"]));
    expect(recruiter).not.toContain("help_request");
    expect(recruiter).not.toContain("task");
    expect(relatedTypesFor(new Set(["finance.view"]))).toEqual([]);
    expect(relatedTypesFor(new Set(["content.manage"]))).toEqual([]);
    expect(relatedTypesFor(new Set(["support.view"]))).toEqual(["ticket"]);
    expect(relatedTypesFor(new Set(["recruitment.assessments", "candidates.manage"]))).toEqual(["booking_slot", "help_request"]);
  });

  it("lets the creator, the assignee, tasks.team and super admins change a task", () => {
    const mine = { createdByUserId: ME, assignedToUserId: OTHER };
    const assigned = { createdByUserId: OTHER, assignedToUserId: ME };
    const others = { createdByUserId: OTHER, assignedToUserId: null };
    expect(canEditTask(viewer(), mine)).toBe(true);
    expect(canEditTask(viewer(), assigned)).toBe(true);
    expect(canEditTask(viewer(), others)).toBe(false);
    expect(canEditTask(viewer(["candidates.view"]), others)).toBe(false);
    expect(canEditTask(viewer(["tasks.team"]), others)).toBe(true);
    expect(canEditTask(viewer([], true), others)).toBe(true);
    expect(canSeeAllTasks(viewer(["tasks.team"]))).toBe(true);
    expect(canSeeAllTasks(viewer(["candidates.manage"]))).toBe(false);
  });

  it("shows other people's tasks only through a record the viewer can open", () => {
    const onCv = { createdByUserId: OTHER, assignedToUserId: OTHER, relatedType: "cv_submission" };
    expect(canSeeTask(viewer(["candidates.view"]), onCv)).toBe(true);
    expect(canSeeTask(viewer(["finance.view"]), onCv)).toBe(false);
    expect(canSeeTask(viewer(), { ...onCv, relatedType: null })).toBe(false);
    expect(canSeeTask(viewer(), { ...onCv, createdByUserId: ME })).toBe(true);
  });
});

describe("labels", () => {
  it("builds follow-up titles from codes or business names only", () => {
    expect(followUpTitle("cv_submission", "VSG-CV-000123")).toBe("Follow up: CV VSG-CV-000123");
    expect(followUpTitle("requirement", "VSG-REQ-000045")).toBe("Follow up: Requirement VSG-REQ-000045");
    expect(followUpTitle("organization", "Gulf Steel Fabrication LLC")).toBe("Follow up: Gulf Steel Fabrication LLC");
    expect(followUpTitle("booking_slot", null)).toBe("Follow up: Booking");
    expect(followUpTitle("help_request", "VSG-HLP-000007")).toBe("Follow up: Help request VSG-HLP-000007");
    expect(relatedText("organization", null)).toBe("Organisation");
    expect(followUpTitle("organization", "x".repeat(300))).toHaveLength(200);
  });
});

describe("task schemas", () => {
  it("refuses a repeating task without a due time", () => {
    expect(staffTaskSchema.safeParse({ title: "Call the employer", recurrence: "weekly" }).success).toBe(false);
    const ok = staffTaskSchema.safeParse({ title: "Call the employer", recurrence: "weekly", dueAt: "2026-12-14T04:30:00.000Z" });
    expect(ok.success && ok.data.recurrence).toBe("weekly");
    expect(staffTaskSchema.parse({ title: "Call" }).recurrence).toBe("none");
    expect(staffTaskUpdateSchema.parse({ id: ID }).recurrence).toBeUndefined();
  });

  it("refuses unknown link types", () => {
    expect(staffTaskSchema.safeParse({ title: "x", relatedType: "payment", relatedId: ID }).success).toBe(false);
    expect(staffTaskSchema.safeParse({ title: "x", relatedType: "help_request", relatedId: ID }).success).toBe(true);
    expect(quickFollowUpSchema.safeParse({ relatedType: "lead", relatedId: ID, when: "tomorrow" }).success).toBe(false);
    expect(quickFollowUpSchema.safeParse({ relatedType: "booking_slot", relatedId: ID, when: "someday" }).success).toBe(false);
    expect(quickFollowUpSchema.safeParse({ relatedType: "booking_slot", relatedId: ID, when: "next_week" }).success).toBe(true);
  });

  it("accepts a snooze only in the future and within 90 days", () => {
    const soon = new Date(Date.now() + 3_600_000).toISOString();
    expect(staffTaskSnoozeSchema.safeParse({ id: ID, until: soon }).success).toBe(true);
    expect(staffTaskSnoozeSchema.safeParse({ id: ID, until: new Date(Date.now() - 60_000).toISOString() }).success).toBe(false);
    expect(staffTaskSnoozeSchema.safeParse({ id: ID, until: new Date(Date.now() + 100 * 86_400_000).toISOString() }).success).toBe(false);
    expect(staffTaskSnoozeSchema.safeParse({ id: ID, until: "" }).success).toBe(false);
    expect(staffTaskSnoozeSchema.safeParse({ id: ID, until: "not a date" }).success).toBe(false);
  });

  it("accepts only a known preset key for a menu snooze (never a time from the page)", () => {
    expect(staffTaskSnoozePresetSchema.parse({ id: ID, preset: "tomorrow" })).toEqual({ id: ID, preset: "tomorrow" });
    expect(staffTaskSnoozePresetSchema.safeParse({ id: ID, preset: "next_year" }).success).toBe(false);
    expect(staffTaskSnoozePresetSchema.safeParse({ id: ID, until: new Date(Date.now() + 3_600_000).toISOString() }).success).toBe(false);
    expect(staffTaskSnoozePresetSchema.safeParse({ id: "not-a-uuid", preset: "hour" }).success).toBe(false);
  });

  it("falls back to safe list filters", () => {
    expect(taskListFiltersSchema.parse({}).view).toBe("today");
    expect(taskListFiltersSchema.parse({ view: "mine" }).view).toBe("today");
    expect(taskListFiltersSchema.parse({ view: "drop table" }).view).toBe("today");
    expect(taskListFiltersSchema.parse({ view: "team", assignee: "not-a-uuid" })).toMatchObject({ view: "team", assignee: undefined });
    expect(taskListFiltersSchema.parse({ view: "record", type: "payment", id: ID })).toMatchObject({ type: undefined, id: ID });
    expect(taskListFiltersSchema.parse({ priority: "huge", task: ID })).toMatchObject({ priority: undefined, task: ID });
  });
});
