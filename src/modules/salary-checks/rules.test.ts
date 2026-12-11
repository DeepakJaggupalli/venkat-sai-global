import { describe, expect, it } from "vitest";

import { SALARY_CHECK_ANSWERS, SALARY_CHECK_OUTCOMES, SALARY_CHECK_PROBLEM_ANSWERS, SALARY_CHECK_SOURCES, SALARY_CHECK_STATUSES } from "@/db/schema/salary-checks";

import {
  addMonths,
  askMonthFor,
  clampDay,
  clampMaxMonths,
  decideStaffAnswer,
  firstSalaryMonth,
  fromMonthParam,
  isProblemMonth,
  isSalaryProblem,
  monthLabel,
  monthsBetween,
  monthStart,
  officeSalaryMessage,
  problemStreak,
  retentionMonth,
  SALARY_ANSWER_LABELS,
  SALARY_ANSWER_VALUES,
  SALARY_ANSWER_WORDS,
  SALARY_CHECKS_PATH,
  SALARY_OUTCOME_LABELS,
  SALARY_OUTCOME_VALUES,
  SALARY_SOURCE_LABELS,
  SALARY_STATUS_LABELS,
  SALARY_TAB_LABELS,
  SALARY_TABS,
  salaryBadge,
  salaryCheckText,
  salaryLinkPath,
  salaryMonthDue,
  salaryStopReason,
  salaryTabHref,
  shortMonthLabel,
  statusForAnswer,
  STOP_REASON_TEXT,
  STOP_REASONS,
  toMonthParam,
  unansweredCutoff,
  watchReasonFor,
} from "./rules";

describe("labels", () => {
  it("cover exactly the schema values", () => {
    expect(Object.keys(SALARY_ANSWER_LABELS)).toEqual([...SALARY_CHECK_ANSWERS]);
    expect(SALARY_ANSWER_VALUES).toEqual([...SALARY_CHECK_ANSWERS]);
    expect(Object.keys(SALARY_ANSWER_WORDS)).toEqual([...SALARY_CHECK_ANSWERS]);
    expect(Object.keys(SALARY_STATUS_LABELS)).toEqual([...SALARY_CHECK_STATUSES]);
    expect(Object.keys(SALARY_OUTCOME_LABELS)).toEqual([...SALARY_CHECK_OUTCOMES]);
    expect(SALARY_OUTCOME_VALUES).toEqual([...SALARY_CHECK_OUTCOMES]);
    expect(Object.keys(SALARY_SOURCE_LABELS)).toEqual([...SALARY_CHECK_SOURCES]);
    expect(Object.keys(SALARY_TAB_LABELS)).toEqual([...SALARY_TABS]);
    expect(Object.keys(STOP_REASON_TEXT)).toEqual([...STOP_REASONS]);
  });

  it("use no exclamation marks and never mention amounts or fees", () => {
    const all = [SALARY_ANSWER_LABELS, SALARY_ANSWER_WORDS, SALARY_STATUS_LABELS, SALARY_OUTCOME_LABELS, SALARY_SOURCE_LABELS, SALARY_TAB_LABELS, STOP_REASON_TEXT].flatMap((m) => Object.values(m));
    for (const text of all) {
      expect(text).not.toContain("!");
      expect(text).not.toMatch(/₹|\binr\b|fee|guarantee/i);
    }
  });

  it("builds the queue and worker links", () => {
    expect(SALARY_CHECKS_PATH).toBe("/admin/checkins/salary");
    expect(salaryTabHref("problems")).toBe("/admin/checkins/salary?show=problems");
    expect(salaryTabHref("problems", "0b6f2d1e-0000-4000-8000-000000000001")).toBe("/admin/checkins/salary?show=problems&org=0b6f2d1e-0000-4000-8000-000000000001");
    expect(salaryLinkPath("ABCDEF123456")).toBe("/checkin/ABCDEF123456/salary");
    expect(salaryLinkPath("ABCDEF123456", "te")).toBe("/checkin/ABCDEF123456/salary?lang=te");
    expect(salaryLinkPath("ABCDEF123456", null)).toBe("/checkin/ABCDEF123456/salary");
  });
});

describe("answers", () => {
  it("treats late, not paid and paid less as problems (the shared schema list)", () => {
    expect(SALARY_CHECK_ANSWERS.filter(isSalaryProblem)).toEqual([...SALARY_CHECK_PROBLEM_ANSWERS]);
    expect(isSalaryProblem(null)).toBe(false);
    expect(isSalaryProblem(undefined)).toBe(false);
    expect(statusForAnswer("on_time")).toBe("ok");
    for (const answer of SALARY_CHECK_PROBLEM_ANSWERS) expect(statusForAnswer(answer)).toBe("open");
  });

  it("does not count a problem closed as no real problem", () => {
    expect(isProblemMonth({ answer: "late" })).toBe(true);
    expect(isProblemMonth({ answer: "late", outcome: "still_unpaid" })).toBe(true);
    expect(isProblemMonth({ answer: "late", outcome: "no_problem" })).toBe(false);
    expect(isProblemMonth({ answer: "on_time" })).toBe(false);
    expect(isProblemMonth({ answer: null })).toBe(false);
  });

  it("lets staff answer a waiting or unanswered month, escalate an on-time one and nothing else", () => {
    for (const answer of SALARY_CHECK_ANSWERS) {
      expect(decideStaffAnswer("waiting", answer)).toBe("set");
      expect(decideStaffAnswer("no_answer", answer)).toBe("set");
      expect(decideStaffAnswer("open", answer)).toBe("already_answered");
      expect(decideStaffAnswer("resolved", answer)).toBe("already_answered");
    }
    expect(decideStaffAnswer("ok", "on_time")).toBe("already_answered");
    for (const answer of SALARY_CHECK_PROBLEM_ANSWERS) expect(decideStaffAnswer("ok", answer)).toBe("escalate");
  });

  it("suggests a watch-list reason only for problems", () => {
    expect(watchReasonFor("late")).toBe("late_pay");
    expect(watchReasonFor("not_paid")).toBe("unpaid_wages");
    expect(watchReasonFor("paid_less")).toBe("unpaid_wages");
    expect(watchReasonFor("on_time")).toBeNull();
    expect(watchReasonFor(null)).toBeNull();
  });

  it("shows a badge for each state", () => {
    expect(salaryBadge({ status: "waiting", answer: null })).toEqual({ label: "Waiting for an answer", tone: "info" });
    expect(salaryBadge({ status: "no_answer", answer: null })).toEqual({ label: "No answer", tone: "neutral" });
    expect(salaryBadge({ status: "ok", answer: "on_time" })).toEqual({ label: "Full salary on time", tone: "success" });
    expect(salaryBadge({ status: "open", answer: "late" })).toEqual({ label: "Paid late", tone: "warning" });
    expect(salaryBadge({ status: "open", answer: "not_paid" })).toEqual({ label: "Not paid", tone: "danger" });
    expect(salaryBadge({ status: "resolved", answer: "paid_less" })).toEqual({ label: "Paid less", tone: "neutral" });
  });

  it("counts problem months in a row ending with the month", () => {
    const history = [
      { month: "2026-11-01", answer: "late" as const },
      { month: "2026-10-01", answer: "not_paid" as const, outcome: "paid" as const },
      { month: "2026-09-01", answer: "paid_less" as const },
      { month: "2026-08-01", answer: "on_time" as const },
      { month: "2026-07-01", answer: "late" as const },
    ];
    expect(problemStreak(history, "2026-11-01")).toBe(3);
    expect(problemStreak(history, "2026-10-01")).toBe(2);
    expect(problemStreak(history, "2026-08-01")).toBe(0);
    expect(problemStreak(history, "2026-12-01")).toBe(0);
    // A month closed as "no real problem", a missing month or an unanswered month ends the run.
    expect(problemStreak([{ month: "2026-11-01", answer: "late" }, { month: "2026-10-01", answer: "late", outcome: "no_problem" }], "2026-11-01")).toBe(1);
    expect(problemStreak([{ month: "2026-11-01", answer: "late" }, { month: "2026-09-01", answer: "late" }], "2026-11-01")).toBe(1);
    expect(problemStreak([{ month: "2026-11-01", answer: "late" }, { month: "2026-10-01", answer: null }], "2026-11-01")).toBe(1);
  });
});

describe("months", () => {
  it("adds and counts months across years", () => {
    expect(monthStart("2026-12-11")).toBe("2026-12-01");
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-01", -1)).toBe("2025-12-01");
    expect(addMonths("2026-01-01", -24)).toBe("2024-01-01");
    expect(addMonths("2026-05-01", 0)).toBe("2026-05-01");
    expect(monthsBetween("2025-11-01", "2026-02-01")).toBe(3);
    expect(monthsBetween("2026-02-01", "2025-11-01")).toBe(-3);
    expect(monthsBetween("2026-02-01", "2026-02-01")).toBe(0);
  });

  it("reads and writes the posted month", () => {
    expect(toMonthParam("2026-11-01")).toBe("2026-11");
    expect(fromMonthParam("2026-11")).toBe("2026-11-01");
    for (const bad of ["2026-13", "2026-00", "1999-12", "2026-1", "2026-11-01", "", null, undefined, "abcd-ef"]) expect(fromMonthParam(bad), String(bad)).toBeNull();
  });

  it("asks about last month once the day is reached, and catches up after a missed day", () => {
    expect(askMonthFor("2026-12-14", 15)).toBeNull();
    expect(askMonthFor("2026-12-15", 15)).toBe("2026-11-01");
    expect(askMonthFor("2026-12-28", 15)).toBe("2026-11-01");
    expect(askMonthFor("2027-01-01", 1)).toBe("2026-12-01");
  });

  it("starts with the first full calendar month after travel", () => {
    expect(firstSalaryMonth("2026-03-01")).toBe("2026-03-01");
    expect(firstSalaryMonth("2026-03-02")).toBe("2026-04-01");
    expect(firstSalaryMonth("2026-12-31")).toBe("2027-01-01");
  });

  it("asks for at most the set number of months", () => {
    expect(salaryMonthDue("2026-03-10", "2026-03-01", 24)).toBe(false);
    expect(salaryMonthDue("2026-03-10", "2026-04-01", 24)).toBe(true);
    expect(salaryMonthDue("2026-03-10", "2028-03-01", 24)).toBe(true);
    expect(salaryMonthDue("2026-03-10", "2028-04-01", 24)).toBe(false);
    expect(salaryMonthDue("2026-03-10", "2026-04-01", 1)).toBe(true);
    expect(salaryMonthDue("2026-03-10", "2026-05-01", 1)).toBe(false);
  });

  it("names months in the worker's language", () => {
    expect(monthLabel("2026-11-01")).toBe("November 2026");
    expect(monthLabel("2026-11-01", "en")).toBe("November 2026");
    expect(monthLabel("2026-11-01", "hi")).toMatch(/नवंबर/);
    expect(monthLabel("2026-11-01", "te")).toMatch(/నవంబర/);
    expect(shortMonthLabel("2026-11-01")).toBe("Nov 2026");
  });
});

describe("salaryStopReason", () => {
  const base = {
    cvStatus: "departed" as const,
    hasCheckin: true,
    isLatestPlacement: true,
    returnStatus: null,
    contractEndsOn: null,
    departedOn: "2026-03-10",
    month: "2026-06-01",
    maxMonths: 24,
  };

  it("asks a departed worker with a check-in", () => {
    expect(salaryStopReason(base)).toBeNull();
  });

  it("stops for each rule, in order", () => {
    expect(salaryStopReason({ ...base, cvStatus: "selected", hasCheckin: false })).toBe("not_departed");
    expect(salaryStopReason({ ...base, hasCheckin: false, isLatestPlacement: false })).toBe("no_checkin");
    expect(salaryStopReason({ ...base, isLatestPlacement: false, returnStatus: "closed" })).toBe("later_placement");
    expect(salaryStopReason({ ...base, returnStatus: "available" })).toBe("back");
    expect(salaryStopReason({ ...base, returnStatus: "closed" })).toBe("back");
    expect(salaryStopReason({ ...base, contractEndsOn: "2026-05-31" })).toBe("contract_ended");
    expect(salaryStopReason({ ...base, month: "2026-03-01" })).toBe("not_yet");
    expect(salaryStopReason({ ...base, month: "2028-04-01" })).toBe("max_months");
  });

  it("keeps asking while the worker is still abroad, and during the month the contract ends", () => {
    expect(salaryStopReason({ ...base, returnStatus: "abroad" })).toBeNull();
    expect(salaryStopReason({ ...base, contractEndsOn: "2026-06-01" })).toBeNull();
    expect(salaryStopReason({ ...base, contractEndsOn: "2026-06-30" })).toBeNull();
  });
});

describe("settings and the daily task", () => {
  it("clamps the day of the month to 1–28", () => {
    expect(clampDay(1)).toBe(1);
    expect(clampDay(28)).toBe(28);
    expect(clampDay("10")).toBe(10);
    for (const bad of [0, 29, 31, 2.5, -1, "", "  ", null, undefined, "x", Number.NaN]) expect(clampDay(bad), String(bad)).toBe(15);
  });

  it("clamps the number of months to 1–60", () => {
    expect(clampMaxMonths(1)).toBe(1);
    expect(clampMaxMonths(60)).toBe(60);
    expect(clampMaxMonths("12")).toBe(12);
    for (const bad of [0, 61, 1.5, "", null, undefined, "x"]) expect(clampMaxMonths(bad), String(bad)).toBe(24);
  });

  it("closes waiting months after 35 days and keeps 24 months", () => {
    const now = new Date("2026-12-15T06:00:00.000Z");
    expect(unansweredCutoff(now).toISOString()).toBe("2026-11-10T06:00:00.000Z");
    expect(retentionMonth("2026-12-15")).toBe("2024-12-01");
  });
});

describe("messages", () => {
  it("sends the first name and month only, with the link last", () => {
    const text = salaryCheckText("Ravi Kumar", "November 2026", "https://example.test/checkin/ABCDEF123456/salary");
    expect(text).toBe(
      "Hello Ravi, this is Venkat Sai. Did you receive your full salary for November 2026 on time? Please tell us with one tap (only our team sees your answer): https://example.test/checkin/ABCDEF123456/salary",
    );
    expect(salaryCheckText("", "November 2026", "u").startsWith("Hello, this is Venkat Sai.")).toBe(true);
    expect(text).not.toContain("!");
  });

  it("writes the office message without amounts", () => {
    expect(officeSalaryMessage("November 2026")).toBe("Hello Venkat Sai, I have a problem with my salary for November 2026 (from my salary check).");
  });
});
