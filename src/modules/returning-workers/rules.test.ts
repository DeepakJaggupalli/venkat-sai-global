import { describe, expect, it } from "vitest";

import { SKILL_ASSESSMENT_RESULTS } from "@/db/schema/training";
import { WORKER_RETURN_OUTCOMES, WORKER_RETURN_SOURCES, WORKER_RETURN_STAFF_OUTCOMES, WORKER_RETURN_STATUSES } from "@/db/schema/worker-returns";

import {
  activeNewJourney,
  ASSESSMENT_RESULT_LABELS,
  checkDates,
  closedRetentionCutoff,
  compareReturning,
  contractEndText,
  dateBounds,
  decideStaffSave,
  decideWorkerReport,
  departedAt,
  dueForReminder,
  latestDeparted,
  newerApplications,
  OUTCOME_LABELS,
  placementsText,
  redeploySuggestion,
  remindDaysFrom,
  retentionDue,
  returningFlagFor,
  shortDate,
  SOURCE_LABELS,
  STAFF_OUTCOME_LABELS,
  STAFF_OUTCOME_VALUES,
  staleCutoff,
  staleVerdict,
  STATUS_LABELS,
  STATUS_TONE,
  welcomeBackText,
  type PhoneCv,
  type ReturningFlag,
} from "./rules";

const sorted = (list: readonly string[]) => [...list].sort();
const TODAY = "2026-12-04";

describe("label maps", () => {
  it("cover the schema enums exactly", () => {
    expect(sorted(Object.keys(STATUS_LABELS))).toEqual(sorted(WORKER_RETURN_STATUSES));
    expect(sorted(Object.keys(STATUS_TONE))).toEqual(sorted(WORKER_RETURN_STATUSES));
    expect(sorted(Object.keys(SOURCE_LABELS))).toEqual(sorted(WORKER_RETURN_SOURCES));
    expect(sorted(Object.keys(STAFF_OUTCOME_LABELS))).toEqual(sorted(WORKER_RETURN_STAFF_OUTCOMES));
    expect(sorted(STAFF_OUTCOME_VALUES)).toEqual(sorted(WORKER_RETURN_STAFF_OUTCOMES));
    expect(sorted(Object.keys(OUTCOME_LABELS))).toEqual(sorted(WORKER_RETURN_OUTCOMES));
    expect(sorted(Object.keys(ASSESSMENT_RESULT_LABELS))).toEqual(sorted(SKILL_ASSESSMENT_RESULTS));
  });

  it("never offer the task-only outcome to staff", () => {
    expect(STAFF_OUTCOME_VALUES).not.toContain("expired");
  });
});

describe("dates", () => {
  it("bounds each field around today", () => {
    expect(dateBounds(TODAY)).toEqual({
      availableFrom: { min: "2026-11-04", max: "2027-12-04" },
      returnedOn: { max: TODAY },
      contractEndsOn: { min: "2026-10-05", max: "2028-12-03" },
    });
  });

  it("accepts the edges and refuses one day past them", () => {
    const back = (availableFrom: string, returnedOn?: string) => checkDates({ situation: "back", availableFrom, returnedOn }, TODAY, "2025-01-10");
    expect(back("2026-11-04")).toEqual([]);
    expect(back("2027-12-04")).toEqual([]);
    expect(back("2026-11-03")).toEqual(["availableFrom"]);
    expect(back("2027-12-05")).toEqual(["availableFrom"]);
    expect(back(TODAY, TODAY)).toEqual([]);
    expect(back(TODAY, "2026-12-05")).toEqual(["returnedOn"]);
    expect(back(TODAY, "2025-01-10")).toEqual([]);
    expect(back(TODAY, "2025-01-09")).toEqual(["returnedOn"]);

    const abroad = (contractEndsOn: string | null, departedOn: string | null = "2025-01-10") => checkDates({ situation: "abroad", contractEndsOn }, TODAY, departedOn);
    expect(abroad("2026-10-05")).toEqual([]);
    expect(abroad("2028-12-03")).toEqual([]);
    expect(abroad("2026-10-04")).toEqual(["contractEndsOn"]);
    expect(abroad("2028-12-04")).toEqual(["contractEndsOn"]);
    expect(abroad(null)).toEqual(["contractEndsOn"]);
    expect(abroad("2026-11-01", "2026-11-01")).toEqual(["contractEndsOn"]);
    expect(abroad("2026-11-01", null)).toEqual([]);
  });

  it("checks only the fields of the chosen situation", () => {
    expect(checkDates({ situation: "back", availableFrom: TODAY, contractEndsOn: "1999-01-01" }, TODAY, null)).toEqual([]);
    expect(checkDates({ situation: "abroad", contractEndsOn: "2027-03-01", availableFrom: "1999-01-01" }, TODAY, null)).toEqual([]);
    expect(checkDates({ situation: "back" }, TODAY, null)).toEqual(["availableFrom"]);
  });
});

describe("placements", () => {
  const cv = (id: string, status: PhoneCv["status"], createdAt: string, statusChangedAt: string | null = null): PhoneCv => ({
    id,
    status,
    createdAt: new Date(createdAt),
    statusChangedAt: statusChangedAt ? new Date(statusChangedAt) : null,
  });

  it("uses the stage change as the travel date, else the creation date", () => {
    expect(departedAt(cv("a", "departed", "2024-01-01", "2024-06-01")).toISOString()).toBe("2024-06-01T00:00:00.000Z");
    expect(departedAt(cv("a", "departed", "2024-01-01")).toISOString()).toBe("2024-01-01T00:00:00.000Z");
  });

  it("picks the latest Departed CV and finds newer applications", () => {
    const first = cv("1", "departed", "2022-01-01", "2022-05-01");
    const second = cv("2", "departed", "2023-01-01", "2023-06-01");
    const before = cv("3", "received", "2023-02-01");
    const rejected = cv("4", "not_suitable", "2024-01-01");
    const fresh = cv("5", "trade_test", "2024-02-01");
    const all = [first, second, before, rejected, fresh];
    expect(latestDeparted(all)?.id).toBe("2");
    expect(latestDeparted([before, rejected])).toBeNull();
    expect(newerApplications(all, second).map((c) => c.id)).toEqual(["5", "4"]);
    expect(activeNewJourney(all, second)?.id).toBe("5");
    expect(activeNewJourney([first, second, rejected], second)).toBeNull();
  });

  it("suggests a later application that travelled or is in progress for Mark redeployed, never a rejected one", () => {
    const rejected = cv("r", "not_suitable", "2024-03-01");
    const fresh = cv("f", "trade_test", "2024-02-01");
    const travelled = cv("t", "departed", "2024-01-01", "2024-04-01");
    expect(redeploySuggestion([rejected, fresh])?.id).toBe("f");
    expect(redeploySuggestion([rejected, fresh, travelled])?.id).toBe("t");
    expect(redeploySuggestion([rejected])).toBeNull();
    expect(redeploySuggestion([])).toBeNull();
  });

  it("breaks a tie on the travel date by id, so the choice is stable", () => {
    const a = cv("a", "departed", "2024-01-01", "2024-06-01");
    const b = cv("b", "departed", "2024-01-01", "2024-06-01");
    expect(latestDeparted([a, b])?.id).toBe("b");
    expect(latestDeparted([b, a])?.id).toBe("b");
  });
});

describe("decisions", () => {
  const opts = (contractEndsOn: string | null = null, newJourney = false) => ({ contractEndsOn, newJourney });

  it("alerts staff once, when the row becomes available", () => {
    expect(decideWorkerReport(null, "back", opts())).toEqual({ status: "available", becameAvailable: true, alert: true, resetReminder: false, reopened: false });
    expect(decideWorkerReport({ status: "available", contractEndsOn: null }, "back", opts())).toMatchObject({ becameAvailable: false, alert: false });
    expect(decideWorkerReport({ status: "abroad", contractEndsOn: "2027-01-01" }, "back", opts())).toMatchObject({ status: "available", alert: true, reopened: false });
    expect(decideWorkerReport({ status: "closed", contractEndsOn: null }, "back", opts())).toMatchObject({ alert: true, reopened: true });
  });

  it("resets the reminder only for a new contract end or a new abroad row", () => {
    expect(decideWorkerReport(null, "abroad", opts("2027-01-01"))).toEqual({ status: "abroad", becameAvailable: false, alert: false, resetReminder: true, reopened: false });
    expect(decideWorkerReport({ status: "abroad", contractEndsOn: "2027-01-01" }, "abroad", opts("2027-01-01"))).toMatchObject({ resetReminder: false });
    expect(decideWorkerReport({ status: "abroad", contractEndsOn: "2027-01-01" }, "abroad", opts("2027-02-01"))).toMatchObject({ resetReminder: true });
    expect(decideWorkerReport({ status: "available", contractEndsOn: null }, "abroad", opts("2027-02-01"))).toMatchObject({ resetReminder: true, alert: false });
  });

  it("sends a worker with a new CV journey to it", () => {
    expect(decideWorkerReport(null, "back", opts(null, true))).toBe("new_journey");
  });

  it("never alerts on a staff save", () => {
    expect(decideStaffSave(null, "back", null)).toEqual({ status: "available", becameAvailable: true, alert: false, resetReminder: false, reopened: false });
    expect(decideStaffSave({ status: "closed", contractEndsOn: null }, "abroad", "2027-01-01")).toMatchObject({ alert: false, reopened: true, resetReminder: true });
  });
});

describe("daily task rules", () => {
  it("reads the reminder setting safely", () => {
    expect(remindDaysFrom(30)).toBe(30);
    expect(remindDaysFrom("60")).toBe(60);
    expect(remindDaysFrom(0)).toBe(0);
    expect(remindDaysFrom(120)).toBe(120);
    for (const bad of [121, -1, 1.5, "abc", "", " ", null, undefined, true]) expect(remindDaysFrom(bad), String(bad)).toBe(45);
  });

  it("reminds once, for contract ends between today and the window (inclusive)", () => {
    const row = (contractEndsOn: string | null, extra: Partial<{ status: "abroad" | "available" | "closed"; remindedAt: Date | null }> = {}) => ({
      status: "abroad" as const,
      remindedAt: null,
      contractEndsOn,
      ...extra,
    });
    expect(dueForReminder(row(TODAY), TODAY, 45)).toBe(true);
    expect(dueForReminder(row("2027-01-18"), TODAY, 45)).toBe(true);
    expect(dueForReminder(row("2027-01-19"), TODAY, 45)).toBe(false);
    expect(dueForReminder(row("2026-12-03"), TODAY, 45)).toBe(false);
    expect(dueForReminder(row(null), TODAY, 45)).toBe(false);
    expect(dueForReminder(row(TODAY, { remindedAt: new Date() }), TODAY, 45)).toBe(false);
    expect(dueForReminder(row(TODAY, { status: "available" }), TODAY, 45)).toBe(false);
    expect(dueForReminder(row(TODAY), TODAY, 0)).toBe(false);
  });

  it("expires open rows untouched for exactly a year", () => {
    const now = new Date("2026-12-04T10:00:00.000Z");
    const cutoff = new Date("2025-12-04T10:00:00.000Z");
    const later = new Date(cutoff.getTime() + 1);
    expect(staleVerdict({ status: "available", updatedAt: cutoff, contractEndsOn: null }, now)).toBe(true);
    expect(staleVerdict({ status: "available", updatedAt: later, contractEndsOn: null }, now)).toBe(false);
    expect(staleVerdict({ status: "abroad", updatedAt: cutoff, contractEndsOn: "2025-12-04" }, now)).toBe(true);
    expect(staleVerdict({ status: "abroad", updatedAt: cutoff, contractEndsOn: "2025-12-05" }, now)).toBe(false);
    expect(staleVerdict({ status: "abroad", updatedAt: cutoff, contractEndsOn: null }, now)).toBe(false);
    expect(staleVerdict({ status: "closed", updatedAt: cutoff, contractEndsOn: null }, now)).toBe(false);
    expect(staleCutoff(now)).toEqual({ at: cutoff, day: "2025-12-04" });
  });

  it("deletes closed rows a year after closing", () => {
    const now = new Date("2026-12-04T10:00:00.000Z");
    const cutoff = closedRetentionCutoff(now);
    expect(cutoff.toISOString()).toBe("2025-12-04T10:00:00.000Z");
    expect(retentionDue(cutoff, now)).toBe(true);
    expect(retentionDue(new Date(cutoff.getTime() + 1), now)).toBe(false);
    expect(retentionDue(null, now)).toBe(false);
  });
});

describe("display", () => {
  it("formats dates without shifting the day", () => {
    expect(shortDate("2027-01-05")).toBe("5 Jan 2027");
  });

  it("labels the badge", () => {
    const base = { id: "r1", availableFrom: null, contractEndsOn: null };
    expect(returningFlagFor({ ...base, status: "available" }, TODAY)).toEqual({ returnId: "r1", status: "available", label: "Back · available now" });
    expect(returningFlagFor({ ...base, status: "available", availableFrom: TODAY }, TODAY)?.label).toBe("Back · available now");
    expect(returningFlagFor({ ...base, status: "available", availableFrom: "2027-01-05" }, TODAY)?.label).toBe("Back · from 5 Jan 2027");
    expect(returningFlagFor({ ...base, status: "abroad", contractEndsOn: "2027-03-01" }, TODAY)?.label).toBe("Abroad · contract ends 1 Mar 2027");
    expect(returningFlagFor({ ...base, status: "abroad" }, TODAY)?.label).toBe("Abroad");
    expect(returningFlagFor({ ...base, status: "closed" }, TODAY)).toBeNull();
  });

  it("puts available returning workers first and keeps everyone else in order", () => {
    const back: ReturningFlag = { returnId: "x", status: "available", label: "Back" };
    const abroad: ReturningFlag = { returnId: "y", status: "abroad", label: "Abroad" };
    const items = [
      { id: "1", flag: null },
      { id: "2", flag: abroad },
      { id: "3", flag: back },
      { id: "4", flag: undefined },
      { id: "5", flag: back },
    ];
    expect([...items].sort((a, b) => compareReturning(a.flag, b.flag)).map((i) => i.id)).toEqual(["3", "5", "1", "2", "4"]);
  });

  it("describes contract ends and placements", () => {
    expect(contractEndText(TODAY, TODAY)).toBe("Ends today");
    expect(contractEndText("2026-12-05", TODAY)).toBe("Ends in 1 day");
    expect(contractEndText("2026-12-24", TODAY)).toBe("Ends in 20 days");
    expect(contractEndText("2026-12-03", TODAY)).toBe("Ended 1 day ago");
    expect(contractEndText("2026-12-01", TODAY)).toBe("Ended 3 days ago");
    expect(placementsText(1)).toBe("Placed by us 1 time");
    expect(placementsText(2)).toBe("Placed by us 2 times");
  });

  it("writes the welcome-back text with the first name and trade only", () => {
    expect(welcomeBackText("Ravi Kumar", "Welder", "https://example.test/requirements")).toBe(
      "Hello Ravi, this is Venkat Sai Global. Welcome back. We placed you abroad as Welder.\n" +
        "Are you looking for a new job? Tell us when you can start and which countries you would like to work in.\n" +
        "Current requirements: https://example.test/requirements",
    );
    const plain = welcomeBackText("", " ", null);
    expect(plain.startsWith("Hello, this is Venkat Sai Global.")).toBe(true);
    expect(plain).toContain("as a skilled worker.");
    expect(plain).not.toContain("Current requirements");
    expect(plain).not.toMatch(/!|guarantee|fee/i);
  });
});
