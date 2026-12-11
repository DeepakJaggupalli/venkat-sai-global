import type { OrgStatus } from "@/db/schema/_constants";
import type { SupportTicketCategory, SupportTicketPriority, SupportTicketStatus } from "@/db/schema/operations";
import type { PartnerIdentifierKind } from "@/db/schema/partner-trust";

import type { PartnerCheckState, PartnerReferralOutcome, ReferralFunnelStep } from "./rules";

/** What the public check may show about a confirmed partner (admin-typed public name and area only). */
export type PartnerCheckMatch = { publicName: string; publicArea: string | null; kind: PartnerIdentifierKind };

/** The partner a value used in a report belongs to, whether or not the public check confirms it (staff-only). */
export type PartnerIdentifierOwner = { organizationId: string; organizationName: string; kind: PartnerIdentifierKind; checkState: PartnerCheckState };

export type PartnerIdentifiers = Record<PartnerIdentifierKind, string[]>;

/** One row of the Command Centre trust list (partners.view). `checkState` null = not on the public check. */
export type PartnerTrustListRow = {
  organizationId: string;
  name: string;
  orgStatus: OrgStatus;
  checkState: PartnerCheckState | null;
  identifierCount: number;
  /**
   * Active members who may submit candidates (role with partner.candidates.submit) and accepted the current code of
   * conduct version, out of all such members. Viewers never accept, so they are not counted.
   */
  conductAccepted: number;
  submittingMembers: number;
  referred: number;
  departed: number;
  openMoneyReports: number;
  moneyReports: number;
  complaints: number;
};

export type PartnerCheckEntryDetail = {
  id: string;
  publicName: string;
  publicArea: string | null;
  isListed: boolean;
  identifiers: PartnerIdentifiers;
  createdAt: Date;
  updatedAt: Date;
  createdByName: string | null;
  updatedByName: string | null;
};

export type PartnerTrustDetail = PartnerTrustListRow & {
  deletedAt: Date | null;
  entry: PartnerCheckEntryDetail | null;
};

export type PartnerReferralRow = {
  submissionId: string;
  code: string;
  /** Candidate profile id and name: only for staff with candidates.view (otherwise null; the code identifies the row). */
  candidateId: string | null;
  candidateName: string | null;
  jobTitle: string | null;
  submittedAt: Date;
  outcome: PartnerReferralOutcome;
};

export type PartnerReferrals = {
  funnel: Record<ReferralFunnelStep, number>;
  counts: Record<PartnerReferralOutcome, number>;
  rows: PartnerReferralRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

/** A complaint, grievance or money report linked to a partner (never requester details or the report text). */
export type PartnerComplaintRow = {
  ticketId: string;
  code: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  isGrievance: boolean;
  moneyReport: boolean;
  createdAt: Date;
};

export type PartnerConductAcceptanceRow = {
  id: string;
  memberName: string | null;
  acceptedByName: string;
  version: string;
  current: boolean;
  acceptedAt: Date;
};

/** The Partner Portal view: the signed-in member's acceptance of the current version and the agency's own public check entry. */
export type ConductStatus = {
  version: string;
  accepted: { acceptedAt: Date; acceptedByName: string } | null;
  /** The agency's contacts the public check confirms, only while it does (listed and verified); otherwise null. */
  publicCheck: { publicName: string; publicArea: string | null; identifiers: PartnerIdentifiers } | null;
};

/** A partner that submitted the signed-in candidate (report form select and People Portal card). */
export type ReporterPartnerOption = { organizationId: string; name: string };
