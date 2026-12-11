import { describe, expect, it } from "vitest";

import { settingMeta } from "@/app/admin/settings/_lib/catalog";
import type { FeatureKey } from "@/config/features";
import { guideFor } from "@/config/portal-guides";
import { SETTINGS } from "@/config/settings";
import { HELP_REQUEST_KINDS } from "@/db/schema/help-requests";
import { SALARY_CHECK_PROBLEM_ANSWERS } from "@/db/schema/salary-checks";
import { HELP_KIND_LABELS } from "@/modules/help-requests/labels";
import { SALARY_ANSWER_LABELS } from "@/modules/salary-checks/rules";

import {
  EMPLOYER_PROBLEM_HELP_KINDS,
  SCORECARD_BOUNDS,
  SCORECARD_DEFAULTS,
  SCORECARD_SETTING_KEYS,
  SCORECARD_SIGNALS,
  SCORECARD_SOURCE_LABELS,
  SCORECARD_SOURCES,
  SCORECARD_TAB_LABELS,
  SCORECARD_TABS,
  SIGNAL_LABELS,
  SIGNAL_RANK,
  SIGNAL_TONE,
  SOURCE_FEATURES,
} from "./constants";
import { employerScorecardHref, employerScorecardListHref } from "./links";
import {
  compareRows,
  daysPastDue,
  employerSignal,
  lookbackStart,
  monthStart,
  placedYears,
  roundOne,
  scorecardSources,
  scorecardThresholds,
  signalRuleText,
  tabCounts,
  unionProblemWorkers,
} from "./rules";
import type { ScorecardFacts, ScorecardListRow, ScorecardSources } from "./types";

const ALL_SWITCHES = new Set<FeatureKey>(Object.values(SOURCE_FEATURES).flat());
const ALL_ON = scorecardSources(ALL_SWITCHES);
const T = scorecardThresholds();
const NONE: ScorecardFacts = { placedTotal: 0, watchLevel: null, problemWorkers: 0, contractNotFixed: 0, oldestOverdueDays: null, avgDaysLatePaid: null };
const facts = (over: Partial<ScorecardFacts>): ScorecardFacts => ({ ...NONE, placedTotal: 2, ...over });
const off = (...keys: (keyof ScorecardSources)[]): ScorecardSources => ({ ...ALL_ON, ...Object.fromEntries(keys.map((k) => [k, false])) });

describe("scorecardSources", () => {
  it("turns a source on only when every switch it needs is on", () => {
    expect(Object.values(ALL_ON).every(Boolean)).toBe(true);
    expect(Object.values(scorecardSources(new Set())).some(Boolean)).toBe(false);
    const checkinsOnly = scorecardSources(new Set<FeatureKey>(["ops.worker_checkins"]));
    expect(checkinsOnly).toMatchObject({ checkin: true, contract: false, salary: false });
    const salaryWithoutCheckins = scorecardSources(new Set<FeatureKey>(["ops.salary_checks", "ops.contract_checks"]));
    expect(salaryWithoutCheckins).toMatchObject({ checkin: false, contract: false, salary: false });
  });
});

describe("scorecardThresholds", () => {
  it("uses the defaults for missing or invalid values", () => {
    expect(T).toEqual({ lookbackMonths: 24, concernWorkers: 3, overdueWatchDays: 30, overdueConcernDays: 90 });
    expect(scorecardThresholds({ lookbackMonths: "abc", concernWorkers: "", overdueWatchDays: null, overdueConcernDays: Number.NaN })).toEqual(T);
  });

  it("reads numbers and numeric strings, rounds and clamps them to the setting bounds", () => {
    expect(scorecardThresholds({ lookbackMonths: "12", concernWorkers: 2.6 })).toMatchObject({ lookbackMonths: 12, concernWorkers: 3 });
    expect(scorecardThresholds({ lookbackMonths: 1, concernWorkers: 1, overdueWatchDays: 0 })).toMatchObject({ lookbackMonths: 3, concernWorkers: 2, overdueWatchDays: 1 });
    expect(scorecardThresholds({ lookbackMonths: 1000, concernWorkers: 99, overdueWatchDays: 999, overdueConcernDays: 9999 })).toEqual({
      lookbackMonths: 120,
      concernWorkers: 50,
      overdueWatchDays: 365,
      overdueConcernDays: 730,
    });
  });

  it("keeps the Concern days above the Watch days", () => {
    expect(scorecardThresholds({ overdueWatchDays: 30, overdueConcernDays: 20 }).overdueConcernDays).toBe(31);
    expect(scorecardThresholds({ overdueWatchDays: 60, overdueConcernDays: 60 }).overdueConcernDays).toBe(61);
    expect(scorecardThresholds({ overdueWatchDays: 30, overdueConcernDays: 31 }).overdueConcernDays).toBe(31);
  });
});

describe("lookbackStart, monthStart, daysPastDue and roundOne", () => {
  it("goes back whole calendar months and keeps the time of day", () => {
    expect(lookbackStart(new Date("2026-12-11T05:30:00.000Z"), 24).toISOString()).toBe("2024-12-11T05:30:00.000Z");
    expect(lookbackStart(new Date("2026-01-15T00:00:00.000Z"), 3).toISOString()).toBe("2025-10-15T00:00:00.000Z");
  });

  it("uses the last day of a shorter month, leap years included", () => {
    expect(lookbackStart(new Date("2026-03-31T10:00:00.000Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(lookbackStart(new Date("2024-03-31T10:00:00.000Z"), 1).toISOString()).toBe("2024-02-29T10:00:00.000Z");
    expect(lookbackStart(new Date("2024-02-29T10:00:00.000Z"), 12).toISOString()).toBe("2023-02-28T10:00:00.000Z");
    expect(lookbackStart(new Date("2026-05-31T10:00:00.000Z"), 1).toISOString()).toBe("2026-04-30T10:00:00.000Z");
  });

  it("counts salary months from the first of the month", () => {
    expect(monthStart("2024-12-11")).toBe("2024-12-01");
    expect(monthStart("2025-02-01")).toBe("2025-02-01");
  });

  it("counts whole days past the due date, never below 0", () => {
    const at = new Date("2026-12-11T12:00:00.000Z");
    expect(daysPastDue(null, at)).toBe(0);
    expect(daysPastDue(undefined, at)).toBe(0);
    expect(daysPastDue(new Date("2026-12-20T00:00:00.000Z"), at)).toBe(0);
    expect(daysPastDue(new Date(at.getTime() - 86_400_000 + 1), at)).toBe(0);
    expect(daysPastDue(new Date(at.getTime() - 100 * 86_400_000), at)).toBe(100);
  });

  it("rounds averages to one decimal place", () => {
    expect(roundOne(12.345)).toBe(12.3);
    expect(roundOne(40)).toBe(40);
  });
});

describe("employerSignal", () => {
  it("is Not enough history without a placement or a reason, and Good with a placement", () => {
    expect(employerSignal(NONE, T, ALL_ON)).toEqual({
      signal: "no_history",
      reasons: [{ code: "no_placements", level: "info", text: "We have not placed a worker with this employer yet." }],
    });
    const good = employerSignal(facts({}), T, ALL_ON);
    expect(good.signal).toBe("good");
    expect(good.reasons[0]?.text).toBe("2 workers placed with this employer, and nothing in our records reached a Watch or Concern limit.");
    // A switched-off source that can change the signal was not read, so Good does not claim every record.
    for (const source of ["watch", "help", "contract", "checkin", "salary"] as const) {
      expect(employerSignal(facts({}), T, off(source)).reasons[0]?.text).toBe("2 workers placed with this employer, and nothing in the records we read reached a Watch or Concern limit.");
    }
    // Information-only sources never change the signal, so being off changes nothing.
    expect(employerSignal(facts({}), T, off("feedback", "reviews", "returns")).reasons[0]?.text).toBe(good.reasons[0]?.text);
    expect(employerSignal(facts({ placedTotal: 1 }), T, ALL_ON).reasons[0]?.text).toMatch(/^1 worker placed/);
  });

  it("follows the watch list: Watch is Watch, Do not send is Concern, and nothing while the switch is off", () => {
    expect(employerSignal(facts({ watchLevel: "watch" }), T, ALL_ON)).toMatchObject({ signal: "watch", reasons: [{ code: "watch_flag", level: "watch" }] });
    expect(employerSignal(facts({ watchLevel: "do_not_send" }), T, ALL_ON)).toMatchObject({ signal: "concern", reasons: [{ code: "do_not_send", level: "concern" }] });
    expect(employerSignal(facts({ watchLevel: "do_not_send" }), T, off("watch")).signal).toBe("good");
    expect(employerSignal({ ...NONE, watchLevel: "watch" }, T, off("watch")).signal).toBe("no_history");
  });

  it("makes one worker with a problem Watch and the Concern number of workers Concern", () => {
    const one = employerSignal(facts({ problemWorkers: 1 }), T, ALL_ON);
    expect(one.signal).toBe("watch");
    expect(one.reasons[0]?.text).toBe("1 worker had a problem in the last 24 months (Concern from 3).");
    expect(employerSignal(facts({ problemWorkers: 2 }), T, ALL_ON).signal).toBe("watch");
    const three = employerSignal(facts({ problemWorkers: 3 }), T, ALL_ON);
    expect(three.signal).toBe("concern");
    expect(three.reasons).toEqual([{ code: "problem_workers", level: "concern", text: "3 different workers had a problem in the last 24 months (Concern from 3)." }]);
    // A Watch even without a placement: a problem is a reason.
    expect(employerSignal({ ...NONE, problemWorkers: 1 }, T, ALL_ON).signal).toBe("watch");
  });

  it("follows the Concern workers setting and ignores problems while every problem source is off", () => {
    const five = scorecardThresholds({ concernWorkers: 5 });
    expect(employerSignal(facts({ problemWorkers: 3 }), five, ALL_ON).signal).toBe("watch");
    expect(employerSignal(facts({ problemWorkers: 5 }), five, ALL_ON).signal).toBe("concern");
    expect(employerSignal(facts({ problemWorkers: 4 }), T, off("help", "contract", "checkin", "salary")).signal).toBe("good");
    expect(employerSignal(facts({ problemWorkers: 4 }), T, off("help", "contract", "checkin")).signal).toBe("concern");
  });

  it("makes a contract check closed as Not fixed Concern, unless contract checks are off", () => {
    expect(employerSignal(facts({ contractNotFixed: 1 }), T, ALL_ON).reasons[0]).toEqual({
      code: "contract_not_fixed",
      level: "concern",
      text: "1 contract check was closed as Not fixed in the last 24 months.",
    });
    expect(employerSignal(facts({ contractNotFixed: 2 }), T, ALL_ON).reasons[0]?.text).toBe("2 contract checks were closed as Not fixed in the last 24 months.");
    expect(employerSignal(facts({ contractNotFixed: 2 }), T, off("contract")).signal).toBe("good");
  });

  it("uses the overdue limits at their exact edges", () => {
    const at = (days: number) => employerSignal(facts({ oldestOverdueDays: days }), T, ALL_ON);
    expect(at(29).signal).toBe("good");
    expect(at(30)).toMatchObject({ signal: "watch", reasons: [{ code: "overdue_invoice", text: "An unpaid invoice is 30 days past its due date (Watch from 30 days)." }] });
    expect(at(89).signal).toBe("watch");
    expect(at(90)).toMatchObject({ signal: "concern", reasons: [{ code: "overdue_invoice", text: "An unpaid invoice is 90 days past its due date (Concern from 90 days)." }] });
    // An overdue invoice counts without a placement too.
    expect(employerSignal({ ...NONE, oldestOverdueDays: 45 }, T, ALL_ON).signal).toBe("watch");
    expect(employerSignal({ ...NONE, oldestOverdueDays: 120 }, T, ALL_ON).signal).toBe("concern");
  });

  it("makes late payment on average Watch from the Watch days", () => {
    expect(employerSignal(facts({ avgDaysLatePaid: 29.9 }), T, ALL_ON).signal).toBe("good");
    const late = employerSignal(facts({ avgDaysLatePaid: 40 }), T, ALL_ON);
    expect(late.signal).toBe("watch");
    expect(late.reasons[0]?.text).toBe("Invoices paid in the last 24 months were 40 days late on average (Watch from 30 days).");
  });

  it("lists every reason, Concern reasons first", () => {
    const result = employerSignal(facts({ watchLevel: "do_not_send", problemWorkers: 1, oldestOverdueDays: 40, avgDaysLatePaid: 35 }), T, ALL_ON);
    expect(result.signal).toBe("concern");
    expect(result.reasons.map((r) => `${r.level}:${r.code}`)).toEqual(["concern:do_not_send", "watch:problem_workers", "watch:overdue_invoice", "watch:late_payments"]);
  });
});

describe("signalRuleText", () => {
  it("prints the current limits", () => {
    const text = signalRuleText(T, ALL_ON);
    expect(text.concern).toEqual([
      "The employer is marked Do not send on the employer watch list.",
      "A contract check was closed as Not fixed in the last 24 months.",
      "3 or more different workers had a problem in the last 24 months.",
      "An unpaid invoice is 90 or more days past its due date.",
    ]);
    expect(text.watch).toContain("An unpaid invoice is 30 or more days past its due date.");
    expect(text.watch).toContain("Invoices paid in the last 24 months were 30 or more days late on average.");
    expect(signalRuleText(scorecardThresholds({ lookbackMonths: 12, concernWorkers: 5 }), ALL_ON).concern).toContain("5 or more different workers had a problem in the last 12 months.");
    expect(text.infoOnly).toBe("Employer feedback, reviews from workers, returning workers and requirements are shown for information. They never change the signal.");
  });

  it("defines a worker with a problem from every source that is on, with the labels staff see", () => {
    const lines = signalRuleText(T, ALL_ON).problemDefinition;
    expect(lines).toHaveLength(5);
    for (const kind of EMPLOYER_PROBLEM_HELP_KINDS) expect(lines[0]).toContain(HELP_KIND_LABELS[kind]);
    for (const answer of SALARY_CHECK_PROBLEM_ANSWERS) expect(lines[3]).toContain(SALARY_ANSWER_LABELS[answer]);
    expect(lines[0]).not.toContain(HELP_KIND_LABELS.health);
  });

  it("leaves out switched-off sources", () => {
    const text = signalRuleText(T, off("watch", "salary", "feedback", "reviews", "returns"));
    expect(text.concern.join(" ")).not.toContain("watch list");
    expect(text.watch.join(" ")).not.toContain("watch list");
    expect(text.problemDefinition.join(" ")).not.toContain("salary check");
    expect(text.problemDefinition).toHaveLength(4);
    expect(text.infoOnly).toBe("Requirements are shown for information. They never change the signal.");
    expect(signalRuleText(T, off("feedback")).infoOnly).toBe("Reviews from workers, returning workers and requirements are shown for information. They never change the signal.");

    const noProblems = signalRuleText(T, off("help", "contract", "checkin", "salary"));
    expect(noProblems.problemDefinition).toEqual([]);
    expect(noProblems.concern.join(" ")).not.toContain("different workers");
    expect(noProblems.watch.join(" ")).not.toContain("had a problem");
  });

  it("names the records read and every switched-off source", () => {
    const all = signalRuleText(T, ALL_ON);
    expect(all.recordsRead).toBe(
      "Records read: Employer watch list, Help requests, Contract checks, Safety check-ins, Salary checks, Employer feedback, Reviews from workers, Returning workers, Requirements and Invoices.",
    );
    expect(all.recordsOff).toBeNull();

    const someOff = signalRuleText(T, off("help", "salary", "reviews"));
    expect(someOff.recordsRead).toBe("Records read: Employer watch list, Contract checks, Safety check-ins, Employer feedback, Returning workers, Requirements and Invoices.");
    expect(someOff.recordsOff).toBe("Not read while switched off in Settings, Modules: Help requests, Salary checks and Reviews from workers.");
    expect(signalRuleText(T, off("contract")).recordsOff).toBe("Not read while switched off in Settings, Modules: Contract checks.");

    const allOff = signalRuleText(T, scorecardSources(new Set()));
    expect(allOff.recordsRead).toBe("Records read: Requirements and Invoices.");
    for (const source of SCORECARD_SOURCES) expect(allOff.recordsOff).toContain(SCORECARD_SOURCE_LABELS[source]);
  });
});

describe("unionProblemWorkers and placedYears", () => {
  it("counts each worker once across sources and skips missing sources", () => {
    const help = new Map([["org-a", new Set(["cv1", "cv2"])]]);
    const salary = new Map([
      ["org-a", new Set(["cv2", "cv3"])],
      ["org-b", new Set(["cv9"])],
    ]);
    const counts = unionProblemWorkers(help, null, salary, undefined);
    expect(counts.get("org-a")).toBe(3);
    expect(counts.get("org-b")).toBe(1);
    expect(counts.get("org-c")).toBeUndefined();
    expect(unionProblemWorkers().size).toBe(0);
  });

  it("puts both journeys side by side, newest year first", () => {
    expect(
      placedYears(
        new Map([
          [2025, 2],
          [2026, 1],
        ]),
        new Map([
          [2026, 3],
          [2024, 1],
        ]),
      ),
    ).toEqual([
      { year: 2026, cv: 1, pipeline: 3, total: 4 },
      { year: 2025, cv: 2, pipeline: 0, total: 2 },
      { year: 2024, cv: 0, pipeline: 1, total: 1 },
    ]);
  });
});

describe("compareRows and tabCounts", () => {
  const row = (name: string, over: Partial<ScorecardListRow> = {}): ScorecardListRow => ({
    id: name,
    name,
    employerKind: null,
    countryCode: null,
    status: "verified",
    signal: "good",
    firstReason: "",
    placedTotal: 0,
    placedThisYear: 0,
    lastPlacedAt: null,
    problemWorkers: 0,
    watchLevel: null,
    oldestOverdueDays: null,
    ...over,
  });
  const rows = [
    row("Delta", { signal: "watch", placedTotal: 5, problemWorkers: 1, lastPlacedAt: new Date("2026-01-01") }),
    row("alpha", { signal: "concern", placedTotal: 1, problemWorkers: 4, lastPlacedAt: new Date("2025-01-01") }),
    row("Charlie", { signal: "no_history" }),
    row("bravo", { signal: "concern", placedTotal: 1, problemWorkers: 3 }),
  ];
  const names = (sort: Parameters<typeof compareRows>[0], dir: "asc" | "desc") => [...rows].sort(compareRows(sort, dir)).map((r) => r.name);

  it("sorts by signal with ties by name", () => {
    expect(names("signal", "desc")).toEqual(["alpha", "bravo", "Delta", "Charlie"]);
    expect(names("signal", "asc")).toEqual(["Charlie", "Delta", "alpha", "bravo"]);
  });

  it("sorts by name ignoring case, and by numbers", () => {
    expect(names("name", "asc")).toEqual(["alpha", "bravo", "Charlie", "Delta"]);
    expect(names("name", "desc")).toEqual(["Delta", "Charlie", "bravo", "alpha"]);
    expect(names("placed", "desc")).toEqual(["Delta", "alpha", "bravo", "Charlie"]);
    expect(names("problems", "desc")).toEqual(["alpha", "bravo", "Delta", "Charlie"]);
  });

  it("puts employers never placed with last by last placed, either way", () => {
    expect(names("lastPlaced", "desc")).toEqual(["Delta", "alpha", "bravo", "Charlie"]);
    expect(names("lastPlaced", "asc")).toEqual(["alpha", "Delta", "bravo", "Charlie"]);
  });

  it("counts employers per tab", () => {
    expect(tabCounts(rows)).toEqual({ all: 4, concern: 2, watch: 1, good: 0, no_history: 1 });
    expect(tabCounts([])).toEqual({ all: 0, concern: 0, watch: 0, good: 0, no_history: 0 });
  });
});

describe("labels, links and settings", () => {
  it("label every signal, tab and source", () => {
    expect(SCORECARD_SIGNALS).toEqual(["concern", "watch", "good", "no_history"]);
    expect(SCORECARD_TABS).toEqual(["all", ...SCORECARD_SIGNALS]);
    for (const s of SCORECARD_SIGNALS) {
      expect(SIGNAL_LABELS[s]).toBeTruthy();
      expect(SIGNAL_TONE[s]).toBeTruthy();
      expect(SCORECARD_TAB_LABELS[s]).toBe(SIGNAL_LABELS[s]);
    }
    expect(SCORECARD_SIGNALS.map((s) => SIGNAL_RANK[s])).toEqual([3, 2, 1, 0]);
    for (const source of SCORECARD_SOURCES) {
      expect(SCORECARD_SOURCE_LABELS[source]).toBeTruthy();
      expect(SOURCE_FEATURES[source].length).toBeGreaterThan(0);
    }
  });

  it("count only help request kinds about the employer", () => {
    for (const kind of EMPLOYER_PROBLEM_HELP_KINDS) expect(HELP_REQUEST_KINDS).toContain(kind);
    expect(HELP_REQUEST_KINDS.filter((kind) => !(EMPLOYER_PROBLEM_HELP_KINDS as readonly string[]).includes(kind))).toEqual(["health", "other", "lost_contact"]);
  });

  it("keep the defaults and bounds equal to the settings catalogue", () => {
    for (const [field, key] of Object.entries(SCORECARD_SETTING_KEYS) as [keyof typeof SCORECARD_SETTING_KEYS, (typeof SCORECARD_SETTING_KEYS)[keyof typeof SCORECARD_SETTING_KEYS]][]) {
      expect(SETTINGS[key].default).toBe(SCORECARD_DEFAULTS[field]);
      expect(settingMeta(key)).toMatchObject({ kind: "number", ...SCORECARD_BOUNDS[field] });
    }
  });

  it("build the list and scorecard URLs", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(employerScorecardHref(id)).toBe(`/admin/employer-scorecard/${id}`);
    expect(employerScorecardListHref()).toBe("/admin/employer-scorecard");
    expect(employerScorecardListHref("all")).toBe("/admin/employer-scorecard");
    expect(employerScorecardListHref("concern")).toBe("/admin/employer-scorecard?tab=concern");
  });
});

describe("help guide", () => {
  it("shows the scorecards section only while its switch is on, to staff who can open them", () => {
    const ids = (permissions: string[], features: ReadonlySet<FeatureKey> | null) => guideFor("admin", permissions, features).sections.map((s) => s.id);
    expect(ids(["orgs.view"], null)).toContain("employer-scorecards");
    expect(ids(["candidates.manage"], new Set<FeatureKey>(["ops.employer_scorecard"]))).toContain("employer-scorecards");
    expect(ids(["orgs.view"], new Set<FeatureKey>())).not.toContain("employer-scorecards");
    expect(ids(["jobs.view"], null)).not.toContain("employer-scorecards");
  });
});
