/**
 * Contract check after arrival: labels and the pure state rules (client-safe; imports only types from the schema).
 * Admin copy is English. The worker-facing words live in the `checkin` catalogue (en/hi/te).
 */
import type { Tone } from "@/components/shared/tones";
import type { ContractCheckAnswer, ContractCheckOutcome, ContractCheckSource, ContractCheckStatus } from "@/db/schema/contract-checks";

/** The staff queue (Command Centre). */
export const CONTRACT_PROBLEMS_PATH = "/admin/checkins/contracts";

export const CONTRACT_ANSWER_LABELS = {
  yes: "Same as the contract",
  no: "Different from the contract",
  not_sure: "Not sure",
} as const satisfies Record<ContractCheckAnswer, string>;
export const CONTRACT_ANSWER_VALUES = Object.keys(CONTRACT_ANSWER_LABELS) as [ContractCheckAnswer, ...ContractCheckAnswer[]];

/** The English words the worker picked (staff alerts quote them). */
export const CONTRACT_ANSWER_WORDS = {
  yes: "Yes, the same",
  no: "No, it is different",
  not_sure: "Not sure",
} as const satisfies Record<ContractCheckAnswer, string>;

export const CONTRACT_STATUS_LABELS = {
  ok: "Same as the contract",
  open: "Open",
  resolved: "Resolved",
} as const satisfies Record<ContractCheckStatus, string>;

export const CONTRACT_OUTCOME_LABELS = {
  fixed: "Fixed: the employer corrected the job or pay",
  worker_accepted: "The worker agreed to the change",
  no_difference: "Checked: no real difference",
  not_fixed: "Not fixed",
} as const satisfies Record<ContractCheckOutcome, string>;
export const CONTRACT_OUTCOME_VALUES = Object.keys(CONTRACT_OUTCOME_LABELS) as [ContractCheckOutcome, ...ContractCheckOutcome[]];

export const CONTRACT_SOURCE_LABELS = {
  checkin: "Check-in",
  portal: "People Portal",
  staff: "Recorded by staff",
} as const satisfies Record<ContractCheckSource, string>;

/** "No" and "Not sure" both need staff to follow up. */
export function isContractProblem(answer: ContractCheckAnswer): boolean {
  return answer !== "yes";
}

export function statusForAnswer(answer: ContractCheckAnswer): Extract<ContractCheckStatus, "ok" | "open"> {
  return isContractProblem(answer) ? "open" : "ok";
}

/**
 * A worker's answer (check-in link or People Portal) against the row already saved for the placement: the first
 * answer is inserted; a later "no" / "not sure" replaces a "yes" so a problem always reaches staff; anything else is
 * ignored (a worker never closes or reopens an item).
 */
export function decideWorkerAnswer(existing: ContractCheckStatus | null, answer: ContractCheckAnswer): "insert" | "escalate" | "ignore" {
  if (existing === null) return "insert";
  return existing === "ok" && isContractProblem(answer) ? "escalate" : "ignore";
}

/** Staff record an answer from a call: the same rules, but anything that changes nothing is reported back to them. */
export function decideStaffAnswer(existing: ContractCheckStatus | null, answer: ContractCheckAnswer): "insert" | "escalate" | "already_answered" {
  if (existing === null) return "insert";
  return existing === "ok" && isContractProblem(answer) ? "escalate" : "already_answered";
}

export type ContractSummary = { answer: ContractCheckAnswer; status: ContractCheckStatus };
export type ContractBadgeView = { label: string; tone: Tone; open: boolean };

/** The badge on a check-in row; null while the worker has not answered. Once resolved it turns neutral. */
export function contractBadge(summary: ContractSummary | null | undefined): ContractBadgeView | null {
  if (!summary) return null;
  const label = summary.answer === "yes" ? "Contract: same" : summary.answer === "no" ? "Contract: different" : "Contract: not sure";
  const tone: Tone = summary.status === "resolved" ? "neutral" : summary.answer === "yes" ? "success" : summary.answer === "no" ? "danger" : "warning";
  return { label, tone, open: summary.status === "open" };
}

/** Where an answer came from, e.g. "Check-in, day 7", "People Portal". */
export function sourceText(source: ContractCheckSource, dayMark: number | null | undefined): string {
  return source === "checkin" && dayMark ? `${CONTRACT_SOURCE_LABELS.checkin}, day ${dayMark}` : CONTRACT_SOURCE_LABELS[source];
}
