import "server-only";

import type { FeatureKey } from "@/config/features";
import type { CandidateSession } from "@/modules/candidates/types";
import { contractCheckStateForUser } from "@/modules/contract-checks/service";
import { getPortalHomeSummary } from "@/modules/document-requests/queries";
import { getPortalHelpContext } from "@/modules/help-requests/queries";
import { salaryCheckStateForUser } from "@/modules/salary-checks/queries";
import { getTravelHomeSummary } from "@/modules/travel-documents/queries";
import { getWorkerTravelSteps, type WorkerTravelStep } from "@/modules/travel-steps/queries";
import { MEDICAL_VISA_FEATURE } from "@/modules/travel-steps/rules";

import type { LinkedCvSubmission } from "../../_lib/dashboard-queries";
import { safe } from "./safe";

/** CV desk statuses while a trip is being prepared (the medical and visa tracker covers these). */
const TRAVELLING = new Set<LinkedCvSubmission["status"]>(["selected", "medical", "visa", "ticket"]);

export type NextStepFacts = {
  helpRequestCode: string | null;
  contractDue: boolean;
  salaryDue: boolean;
  documentRequestsToSend: number;
  travelDocumentsYourTurn: number;
  /** Tracker step of the latest travelling CV. */
  travelStep: WorkerTravelStep | null;
};

export const NO_NEXT_STEP_FACTS: NextStepFacts = { helpRequestCode: null, contractDue: false, salaryDue: false, documentRequestsToSend: 0, travelDocumentsYourTurn: 0, travelStep: null };

/**
 * The facts "Your next step" needs beyond what the home page already loads, read through each feature's own
 * service (no new SQL) and scoped like its home card: the account, its candidate profile, or CVs linked by the
 * verified phone number (`cvs` comes from listLinkedCvSubmissions, never from the client). A switched-off feature
 * contributes nothing; each read fails soft. Adults only: the page passes NO_NEXT_STEP_FACTS for a minor.
 */
export async function loadNextStepFacts(session: CandidateSession, cvs: readonly LinkedCvSubmission[], on: ReadonlySet<FeatureKey>): Promise<NextStepFacts> {
  const { user } = session;
  const travellingCv = cvs.find((cv) => TRAVELLING.has(cv.status)) ?? null;
  // The step lives on /talent/travel, which needs the travel documents switch too.
  const stepsOn = Boolean(travellingCv) && on.has(MEDICAL_VISA_FEATURE) && on.has("ops.travel_documents");
  const [help, contract, salary, documents, travel, steps] = await Promise.all([
    on.has("ops.help_requests") ? safe("nextStep.help", () => getPortalHelpContext(user), null) : null,
    safe("nextStep.contract", () => contractCheckStateForUser(user), null),
    safe("nextStep.salary", () => salaryCheckStateForUser(user), null),
    on.has("ops.document_requests") ? safe("nextStep.documents", () => getPortalHomeSummary(session), null) : null,
    on.has("ops.travel_documents") ? safe("nextStep.travel", () => getTravelHomeSummary(session), null) : null,
    stepsOn && travellingCv ? safe("nextStep.travelSteps", () => getWorkerTravelSteps([travellingCv.id]), null) : null,
  ]);
  return {
    helpRequestCode: help?.openRequest?.code ?? null,
    contractDue: Boolean(contract?.due),
    salaryDue: Boolean(salary?.due),
    documentRequestsToSend: documents?.toSend ?? 0,
    travelDocumentsYourTurn: travel?.yourTurn ?? 0,
    travelStep: travellingCv ? (steps?.get(travellingCv.id) ?? null) : null,
  };
}
