/**
 * Shapes returned by the requirement-costs queries (client-safe: types only).
 */
import type { InvoiceDocumentType, InvoiceStatus } from "@/db/schema/commercial";
import type { RequirementStatus } from "@/db/schema/operations";
import type { RequirementCostCategory } from "@/db/schema/requirement-costs";
import type { FileSummary } from "@/modules/files/types";

import type { CostAmount, ProfitRow } from "./profit";

export type RequirementCostItem = {
  id: string;
  category: RequirementCostCategory;
  amountMinor: number;
  currency: string;
  /** 'YYYY-MM-DD'. */
  spentOn: string;
  paidTo: string;
  note: string | null;
  receipt: FileSummary | null;
  createdByName: string | null;
  createdAt: Date;
};

export type CountedInvoice = {
  id: string;
  code: string | null;
  documentType: InvoiceDocumentType;
  status: InvoiceStatus;
  currency: string;
  issuedAt: Date | null;
  organizationName: string | null;
  /** Subtotal minus discount (before tax). */
  netMinor: number;
  /** Credit notes against it (before tax), excluding void ones. */
  creditedMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  amountRefundedMinor: number;
};

export type RequirementMoney = {
  requirement: {
    id: string;
    code: string;
    title: string;
    status: RequirementStatus;
    organizationId: string | null;
    quotedFeeMinor: number | null;
    quotedFeeCurrency: string | null;
  };
  /** Own organisation, else the organisation of the first counted invoice, else the name typed on the public form. */
  employerName: string | null;
  /** Organisation whose invoices may count here (own, else the first counted invoice's); null = any employer. */
  invoiceOrganizationId: string | null;
  costs: RequirementCostItem[];
  invoices: CountedInvoice[];
  profit: ProfitRow[];
  costTotals: CostAmount[];
};

/** "By requirement" row; `requirementId` null = invoices not counted to any requirement. */
export type RequirementProfitRow = ProfitRow & {
  requirementId: string | null;
  code: string | null;
  title: string | null;
  status: RequirementStatus | null;
  organizationId: string | null;
  employerName: string | null;
};

/** "By employer" row; `organizationId` null = requirements without an employer account. */
export type EmployerProfitRow = ProfitRow & {
  organizationId: string | null;
  employerName: string | null;
  requirementsWithCosts: number;
};

export type ProfitReport<T> = {
  rows: T[];
  /** Per currency, for the same period and employer, independent of the row cap. */
  totals: ProfitRow[];
  truncated: boolean;
};

export type CostLine = {
  id: string;
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  employerName: string | null;
  category: RequirementCostCategory;
  amountMinor: number;
  currency: string;
  spentOn: string;
  paidTo: string;
  note: string | null;
  receipt: FileSummary | null;
  createdByName: string | null;
  createdAt: Date;
};

export type ReportPeriod = { from?: string; to?: string };
