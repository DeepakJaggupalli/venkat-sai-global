/** Client-safe labels and paths for UPI payments (see src/db/schema/upi-payments.ts). */
import type { UpiPaymentPurpose, UpiPaymentStatus } from "@/db/schema/upi-payments";

export type { UpiPaymentPurpose, UpiPaymentStatus };

export const UPI_PAYMENT_PURPOSES = ["training_fee", "trade_test_fee", "resume_service", "other"] as const satisfies readonly UpiPaymentPurpose[];
export const UPI_PAYMENT_STATUSES = ["requested", "submitted", "confirmed", "rejected", "cancelled"] as const satisfies readonly UpiPaymentStatus[];

export const PAYMENTS_ADMIN_PATH = "/admin/payments";

export const UPI_PURPOSE_LABELS: Record<UpiPaymentPurpose, string> = {
  training_fee: "Training fee",
  trade_test_fee: "Trade test fee",
  resume_service: "Resume service",
  other: "Other",
};

export const UPI_STATUS_LABELS: Record<UpiPaymentStatus, string> = {
  requested: "Link sent, not paid yet",
  submitted: "Paid, waiting for you to confirm",
  confirmed: "Confirmed",
  rejected: "Not found in the bank",
  cancelled: "Cancelled",
};

export const UPI_STATUS_TONE: Record<UpiPaymentStatus, "info" | "warning" | "success" | "danger" | "neutral"> = {
  requested: "info",
  submitted: "warning",
  confirmed: "success",
  rejected: "danger",
  cancelled: "neutral",
};

/** "INR 1,500" (explicit currency, no symbol, so it prints everywhere). */
export function formatInr(amountMinor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, currencyDisplay: "code", maximumFractionDigits: 2, minimumFractionDigits: amountMinor % 100 ? 2 : 0 })
      .format(amountMinor / 100)
      .replace(/ /g, " ");
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

/** UPI deep link (NPCI "upi://pay"), opened by any UPI app; the QR code encodes the same text. */
export function upiDeepLink(input: { vpa: string; payee: string; amountMinor: number; note: string }): string {
  const q = new URLSearchParams({ pa: input.vpa, pn: input.payee, am: (input.amountMinor / 100).toFixed(2), cu: "INR", tn: input.note.slice(0, 60) });
  return `upi://pay?${q.toString().replace(/\+/g, "%20")}`;
}
