import type { CandidateDocumentType, CandidateVerificationStatus } from "@/db/schema/candidates";
import type { CvSubmissionDocumentKind, CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { FileSummary } from "@/modules/files/types";
import type { CandidateMobilisationView } from "@/modules/recruitment/types";

/** One open mobilisation of the worker (application track), with only the checklist files the worker may open. */
export type TravelMobilisation = {
  applicationId: string;
  jobTitle: string;
  /** Public employer name (confidential employers stay hidden, as on the application page). */
  employerName: string;
  destinationCountryCode: string;
  mobilisation: CandidateMobilisationView;
  /** Keyed by file id: only files the worker may open (their own uploads and copies shared with them). */
  files: Record<string, FileSummary>;
};

/** A website CV linked by the verified phone number, at a travel stage (CV track). Kinds and dates only, never files. */
export type TravelCv = {
  id: string;
  code: string;
  trade: string;
  requirementTitle: string | null;
  status: CvSubmissionStatus;
  countryCode: string | null;
  passportExpiry: string | null;
  documents: { kind: CvSubmissionDocumentKind; receivedAt: Date }[];
  /** Short-lived signed token for /send-cv/documents/upload (null when not asked for). */
  uploadToken: string | null;
};

export type TravelProfileDocument = {
  id: string;
  type: CandidateDocumentType;
  title: string | null;
  status: CandidateVerificationStatus;
  expiresOn: string | null;
};

export type TravelOverview = {
  mobilisations: TravelMobilisation[];
  cvs: TravelCv[];
  profileDocuments: TravelProfileDocument[];
  phoneVerified: boolean;
};

/** Home card numbers over trips still being prepared: the worker's turn, required items done of total, journeys. */
export type TravelHomeSummary = { yourTurn: number; done: number; total: number; journeys: number };
