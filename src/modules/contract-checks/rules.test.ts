import { describe, expect, it } from "vitest";

import { CONTRACT_CHECK_ANSWERS, CONTRACT_CHECK_OUTCOMES, CONTRACT_CHECK_SOURCES, CONTRACT_CHECK_STATUSES } from "@/db/schema/contract-checks";

import {
  CONTRACT_ANSWER_LABELS,
  CONTRACT_ANSWER_VALUES,
  CONTRACT_ANSWER_WORDS,
  CONTRACT_OUTCOME_LABELS,
  CONTRACT_OUTCOME_VALUES,
  CONTRACT_SOURCE_LABELS,
  CONTRACT_STATUS_LABELS,
  contractBadge,
  decideStaffAnswer,
  decideWorkerAnswer,
  isContractProblem,
  sourceText,
  statusForAnswer,
} from "./rules";

describe("contract check rules", () => {
  it("opens an item for no and not sure only", () => {
    expect(statusForAnswer("yes")).toBe("ok");
    expect(statusForAnswer("no")).toBe("open");
    expect(statusForAnswer("not_sure")).toBe("open");
    expect(isContractProblem("yes")).toBe(false);
    expect(isContractProblem("no")).toBe(true);
    expect(isContractProblem("not_sure")).toBe(true);
  });

  it("decides a worker answer: insert first, escalate a yes, ignore the rest", () => {
    expect(decideWorkerAnswer(null, "yes")).toBe("insert");
    expect(decideWorkerAnswer(null, "no")).toBe("insert");
    expect(decideWorkerAnswer("ok", "no")).toBe("escalate");
    expect(decideWorkerAnswer("ok", "not_sure")).toBe("escalate");
    expect(decideWorkerAnswer("ok", "yes")).toBe("ignore");
    for (const status of ["open", "resolved"] as const) {
      for (const answer of CONTRACT_CHECK_ANSWERS) expect(decideWorkerAnswer(status, answer), `${status} ${answer}`).toBe("ignore");
    }
  });

  it("decides a staff answer and reports what changes nothing", () => {
    expect(decideStaffAnswer(null, "not_sure")).toBe("insert");
    expect(decideStaffAnswer("ok", "no")).toBe("escalate");
    expect(decideStaffAnswer("ok", "not_sure")).toBe("escalate");
    expect(decideStaffAnswer("ok", "yes")).toBe("already_answered");
    expect(decideStaffAnswer("open", "no")).toBe("already_answered");
    expect(decideStaffAnswer("resolved", "no")).toBe("already_answered");
  });

  it("has a label for every schema value", () => {
    expect(Object.keys(CONTRACT_ANSWER_LABELS).sort()).toEqual([...CONTRACT_CHECK_ANSWERS].sort());
    expect(Object.keys(CONTRACT_ANSWER_WORDS).sort()).toEqual([...CONTRACT_CHECK_ANSWERS].sort());
    expect([...CONTRACT_ANSWER_VALUES].sort()).toEqual([...CONTRACT_CHECK_ANSWERS].sort());
    expect(Object.keys(CONTRACT_STATUS_LABELS).sort()).toEqual([...CONTRACT_CHECK_STATUSES].sort());
    expect(Object.keys(CONTRACT_OUTCOME_LABELS).sort()).toEqual([...CONTRACT_CHECK_OUTCOMES].sort());
    expect([...CONTRACT_OUTCOME_VALUES].sort()).toEqual([...CONTRACT_CHECK_OUTCOMES].sort());
    expect(Object.keys(CONTRACT_SOURCE_LABELS).sort()).toEqual([...CONTRACT_CHECK_SOURCES].sort());
  });

  it("builds the check-in badge", () => {
    expect(contractBadge(undefined)).toBeNull();
    expect(contractBadge(null)).toBeNull();
    expect(contractBadge({ answer: "yes", status: "ok" })).toEqual({ label: "Contract: same", tone: "success", open: false });
    expect(contractBadge({ answer: "no", status: "open" })).toEqual({ label: "Contract: different", tone: "danger", open: true });
    expect(contractBadge({ answer: "not_sure", status: "open" })).toEqual({ label: "Contract: not sure", tone: "warning", open: true });
    expect(contractBadge({ answer: "no", status: "resolved" })).toEqual({ label: "Contract: different", tone: "neutral", open: false });
  });

  it("names where an answer came from", () => {
    expect(sourceText("checkin", 7)).toBe("Check-in, day 7");
    expect(sourceText("checkin", null)).toBe("Check-in");
    expect(sourceText("portal", null)).toBe("People Portal");
    expect(sourceText("staff", 30)).toBe("Recorded by staff");
  });
});
