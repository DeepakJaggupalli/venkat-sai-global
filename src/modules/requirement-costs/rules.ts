/**
 * Pure rules for costs and profit per requirement (no I/O; client-safe; unit-tested in rules.test.ts).
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { InvoiceDocumentType, InvoiceStatus } from "@/db/schema/commercial";
import type { OrgType } from "@/db/schema/_constants";
import { MAX_AMOUNT_MINOR } from "@/modules/commercial/constants";
import { parseDecimalToMinor, type ParsedAmount } from "@/modules/commercial/money";

/** Switch of the whole feature (Settings, Modules): cards, report, export and actions. */
export const REQUIREMENT_COSTS_FEATURE = "commercial.requirement_costs" satisfies FeatureKey;

/** Reading costs, counted invoices and profit (Finance, Administrator). */
export const REQUIREMENT_COSTS_READ = "commercial.reports" satisfies PlatformPermission;
/** Adding, editing and removing costs, counting invoices (Finance, Administrator). */
export const REQUIREMENT_COSTS_WRITE = "commercial.payments" satisfies PlatformPermission;

/** Costs before this day are refused as typos. */
export const EARLIEST_SPENT_ON = "2000-01-01";

/** Exact minor units of a cost typed by staff; zero and negative amounts are refused. */
export function parseCostAmount(amount: string, minorUnits: number): ParsedAmount {
  const parsed = parseDecimalToMinor(amount, minorUnits);
  if (!parsed.ok) return parsed;
  if (parsed.minor <= 0) return { ok: false, error: "Enter an amount above zero" };
  if (parsed.minor > MAX_AMOUNT_MINOR) return { ok: false, error: "Amount is too large" };
  return parsed;
}

function nextDay(isoDay: string): string {
  return new Date(Date.parse(`${isoDay}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * The date paid may not lie in the future. `today` is the platform's calendar day; one day of slack covers staff
 * working ahead of the platform time zone. Null when the date is fine.
 */
export function checkSpentOn(spentOn: string, today: string): string | null {
  if (spentOn < EARLIEST_SPENT_ON) return "Enter a date from 2000 onwards";
  if (spentOn > nextDay(today)) return "The date paid cannot be in the future";
  return null;
}

/**
 * Employer whose invoices count for a requirement: its own organisation or, for a request from the public form,
 * the organisation of the first invoice counted for it. Null while neither exists.
 */
export function requirementEmployerId(requirementOrganizationId: string | null, linkedInvoiceOrganizationIds: readonly (string | null)[]): string | null {
  return requirementOrganizationId ?? linkedInvoiceOrganizationIds.find((id): id is string => Boolean(id)) ?? null;
}

export type LinkableInvoice = {
  documentType: InvoiceDocumentType;
  status: InvoiceStatus;
  organizationId: string | null;
  organizationType: OrgType | null;
};

/** Why an invoice cannot count for a requirement (plain English), or null when it can. */
export function invoiceLinkProblem(
  invoice: LinkableInvoice,
  requirement: { organizationId: string | null },
  linkedInvoiceOrganizationIds: readonly (string | null)[],
): string | null {
  if (invoice.documentType !== "invoice") return "Credit notes count with their invoice. Count the invoice instead.";
  if (invoice.status === "draft") return "Issue the invoice before counting it.";
  if (invoice.status === "void") return "A void invoice cannot be counted.";
  if (!invoice.organizationId) return "Only invoices to an employer organisation can be counted. This one is to a person.";
  if (invoice.organizationType !== "employer") return "Only invoices to employers can be counted. This one is to a recruitment partner or institution.";
  if (requirement.organizationId) {
    return invoice.organizationId === requirement.organizationId ? null : "This invoice is to another employer. Count only invoices to this requirement's employer.";
  }
  const employerId = requirementEmployerId(null, linkedInvoiceOrganizationIds);
  if (employerId && employerId !== invoice.organizationId) {
    return "The invoices already counted here are to another employer. A requirement from the public form counts invoices to one employer only.";
  }
  return null;
}
