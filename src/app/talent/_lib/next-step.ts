import type { TravelTrackStep } from "@/db/schema/travel-steps";

import type { TalentChecklistKey } from "./dashboard";

/**
 * "Your next step" on the People Portal home (talent.home_next_step): the one most important thing the worker can do
 * now, picked from their own records in a fixed order. Pure (tested without a database); the page loads the facts,
 * formats dates in the worker's time zone and turns the result into words (worker-home `next.<key>.title/body/cta`).
 */

export const NEXT_STEP_KEYS = [
  "help",
  "contract",
  "salary",
  "documentRequests",
  "rejectedDocuments",
  "travelDocuments",
  "travelProblem",
  "medical",
  "interview",
  "tradeTest",
  "interviewDay",
  "training",
  "bookTest",
  "travelMedical",
  "travelVisa",
  "travelTicket",
  "travelReady",
  "profile",
  "jobs",
] as const;
export type NextStepKey = (typeof NEXT_STEP_KEYS)[number];

/** Something with a date: a recruitment interview or a booked seat (trade test, training, interview day). */
export type NextStepEvent = {
  key: Extract<NextStepKey, "interview" | "tradeTest" | "interviewDay" | "training">;
  /** Sort key: epoch milliseconds of the start. */
  startsAt: number;
  /** True when it is today in the worker's time zone. */
  today: boolean;
  href: string;
  /** "Add to calendar" link (null: none or switched off). */
  calendarHref: string | null;
  /** Already formatted for the worker: what it is, when and where. */
  what: string;
  when: string;
  place: string | null;
};

export type NextStepTravel = {
  step: TravelTrackStep;
  /** Medical unfit or visa rejected: only "our office will call you" is shown. */
  blocked: boolean;
  /** YYYY-MM-DD of the medical appointment while the medical is not done. */
  medicalOn: string | null;
  medicalWhen: string | null;
  medicalCentre: string | null;
  travelWhen: string | null;
};

export type NextStepInput = {
  /** Under 18: only profile, training and jobs (no overseas steps, CONVENTIONS 15.6). */
  minor: boolean;
  today: string;
  /** Code of the worker's open help request (null: none, or help requests are off). */
  helpRequestCode: string | null;
  contractDue: boolean;
  salaryDue: boolean;
  /** Documents our team asked for that the worker has not sent yet. */
  documentRequestsToSend: number;
  /** Profile documents our team could not accept. */
  rejectedDocuments: number;
  /** Travel checklist items waiting on the worker. */
  travelDocumentsYourTurn: number;
  /** Medical and visa tracker step of the latest travelling CV (null: none, or a switch is off). */
  travel: NextStepTravel | null;
  /** Upcoming interviews and booked seats (any order). */
  events: readonly NextStepEvent[];
  /** Latest CV is at the trade test step and no trade test is booked (null: no such CV, or bookings are off). */
  bookTestCvCode: string | null;
  /** First unfinished profile checklist step (null: profile done). */
  profileStep: { key: TalentChecklistKey; href: string } | null;
};

export type NextStep = {
  key: NextStepKey;
  href: string;
  vars: Record<string, string | number>;
  /** Facts shown as rows under the text. */
  when?: string | null;
  place?: string | null;
  today?: boolean;
  calendarHref?: string | null;
};

const TRAVEL_PATH = "/talent/travel";

function travelProgress(travel: NextStepTravel): NextStep {
  const key: NextStepKey = travel.step === "medical" ? "travelMedical" : travel.step === "ticket" ? "travelTicket" : travel.step === "ready" ? "travelReady" : "travelVisa";
  return { key, href: TRAVEL_PATH, vars: {}, when: travel.travelWhen };
}

/**
 * The single next step, in this order: an open help request, a contract or salary question waiting, documents our
 * team asked for (then documents we could not accept), travel documents or the medical waiting on the worker (or a
 * travel problem), the soonest interview or booked test, booking the trade test the CV is waiting for, travel steps
 * in progress, finishing the profile, and finally browsing jobs. A minor only gets training, profile and jobs.
 */
export function pickNextStep(input: NextStepInput): NextStep {
  const soonest = [...input.events]
    .filter((e) => !input.minor || e.key === "training")
    .sort((a, b) => a.startsAt - b.startsAt)[0];
  const event = (e: NextStepEvent): NextStep => ({ key: e.key, href: e.href, vars: { what: e.what }, when: e.when, place: e.place, today: e.today, calendarHref: e.calendarHref });

  if (!input.minor) {
    if (input.helpRequestCode) return { key: "help", href: "/talent/need-help", vars: { code: input.helpRequestCode } };
    if (input.contractDue) return { key: "contract", href: "#contract-check", vars: {} };
    if (input.salaryDue) return { key: "salary", href: "#salary-check", vars: {} };
    if (input.documentRequestsToSend > 0) return { key: "documentRequests", href: "/talent/document-requests", vars: { count: input.documentRequestsToSend } };
    if (input.rejectedDocuments > 0) return { key: "rejectedDocuments", href: "/talent/profile#documents", vars: { count: input.rejectedDocuments } };
    if (input.travelDocumentsYourTurn > 0) return { key: "travelDocuments", href: TRAVEL_PATH, vars: { count: input.travelDocumentsYourTurn } };
    const travel = input.travel;
    if (travel?.blocked) return { key: "travelProblem", href: TRAVEL_PATH, vars: {} };
    if (travel && travel.step === "medical" && travel.medicalOn && travel.medicalOn >= input.today) {
      return { key: "medical", href: TRAVEL_PATH, vars: {}, when: travel.medicalWhen, place: travel.medicalCentre, today: travel.medicalOn === input.today };
    }
    if (soonest) return event(soonest);
    if (input.bookTestCvCode) return { key: "bookTest", href: "/book?kind=trade_test", vars: { code: input.bookTestCvCode } };
    if (travel) return travelProgress(travel);
  } else if (soonest) {
    return event(soonest);
  }
  if (input.profileStep) return { key: "profile", href: input.profileStep.href, vars: { item: input.profileStep.key } };
  return { key: "jobs", href: "/talent/jobs", vars: {} };
}
