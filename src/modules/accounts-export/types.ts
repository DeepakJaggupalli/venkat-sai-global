import type { InvoiceDocumentType, InvoiceStatus, InvoiceTaxTreatment, TaxRateKind } from "@/db/schema/commercial";

/** Tax per kind summed from the invoice's lines (`invoice_lines.taxes`), as recorded; a kind is absent when none. */
export type TaxByKind = Partial<Record<Exclude<TaxRateKind, "none">, number>>;

/** One issued (or voided) invoice or credit note. Dates are calendar days in the platform time zone. */
export type InvoiceRow = {
  id: string;
  date: string;
  documentType: InvoiceDocumentType;
  code: string;
  originalCode: string | null;
  status: InvoiceStatus;
  buyerName: string;
  /** "GSTIN 37ABCDE1234F1Z5" style: the type and the number as frozen on the invoice. */
  buyerTaxId: string | null;
  buyerTaxIdType: string | null;
  buyerTaxIdNumber: string | null;
  placeOfSupply: string | null;
  taxTreatment: InvoiceTaxTreatment;
  purchaseOrder: string | null;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  taxByKind: TaxByKind;
  voidReason: string | null;
};

/** Money received: an invoice payment (payments) or a confirmed UPI payment (upi_payments). */
export type PaymentRow = {
  id: string;
  source: "invoice_payment" | "upi";
  date: string;
  /** Payment code (VSG-PAY-...) or UPI receipt number (VSG-RCT-...). */
  number: string;
  party: string;
  invoiceCode: string | null;
  /** UPI purpose label (training fee...); null for invoice payments. */
  purpose: string | null;
  howPaid: string | null;
  reference: string | null;
  currency: string;
  amountMinor: number;
  refundedMinor: number;
  feeMinor: number | null;
  status: string;
};

/** Money paid out: an office expense (or a petty cash top-up, a transfer) or a cost recorded on a requirement. */
export type ExpenseRow = {
  id: string;
  source: "office" | "requirement";
  date: string;
  /** EXP-XXXXXXXX / COST-XXXXXXXX (short id: these entries have no code). */
  number: string;
  /** Cash put into the petty cash box: listed, never counted as spending. */
  transfer: boolean;
  whatFor: string;
  paidTo: string;
  howPaid: string | null;
  requirementCode: string | null;
  currency: string;
  amountMinor: number;
  note: string | null;
  hasReceipt: boolean;
};

export type CappedRows<T> = { items: T[]; total: number };

/** Sums per currency in the period (never capped, never added across currencies). */
export type AccountsSummary = {
  invoices: { documentType: InvoiceDocumentType; currency: string; entries: number; beforeTaxMinor: number; taxMinor: number; totalMinor: number; taxByKind: TaxByKind }[];
  /** Void documents in the period: listed in the sheet, never counted. */
  voidInvoices: number;
  payments: { source: PaymentRow["source"]; currency: string; entries: number; amountMinor: number }[];
  expenses: { group: "office" | "requirement" | "petty_cash_in"; currency: string; entries: number; amountMinor: number }[];
};
