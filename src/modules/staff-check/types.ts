import type { PartnerIdentifierKind } from "@/db/schema/partner-trust";
import type { StaffIdentifierKind } from "@/db/schema/staff-verifications";

/**
 * Answer of the public check (client-safe). Only the admin-entered public name and role of a confirmed team member,
 * the public name and area of a confirmed sourcing partner, or which kind of office contact matched. "not_found" is
 * the same object for every other case: never listed, hidden, former or suspended staff, hidden or unverified
 * partners, or a value of another kind.
 */
export type StaffCheckResult =
  | { status: "staff"; name: string; role: string; matchedBy: StaffIdentifierKind }
  /** A listed, verified sourcing partner (ops.partner_trust): its public name and optional area only. */
  | { status: "partner"; name: string; area: string | null; matchedBy: PartnerIdentifierKind }
  | { status: "office"; kind: "phone" | "email" }
  | { status: "not_found" };

/** Result of the public report form (null code: the honeypot answer, nothing was stored). */
export type FraudReportResult = { code: string | null };

/** Whether a listed team member is shown on the public check (computed, never stored). */
export type StaffVerificationState = "shown" | "hidden" | "not_active";

export type StaffVerificationListItem = {
  id: string;
  userId: string;
  publicName: string;
  publicRole: string;
  accountName: string;
  state: StaffVerificationState;
  counts: Record<StaffIdentifierKind, number>;
  updatedAt: Date;
};

export type StaffVerificationDetail = Omit<StaffVerificationListItem, "counts"> & {
  isListed: boolean;
  identifiers: Record<StaffIdentifierKind, string[]>;
  createdAt: Date;
  createdByName: string | null;
  updatedByName: string | null;
};
