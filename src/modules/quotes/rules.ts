/**
 * Pure rules for quotes (client-safe: no server imports). Money is integer minor units of the quote's one currency;
 * nothing here converts or adds across currencies. Expiry is derived: a sent quote past its validity date is
 * "expired" (no task changes the row).
 */
import type { FeatureKey } from "@/config/features";
import type { EmployerQuoteLineKind, EmployerQuoteStatus } from "@/db/schema/employer-quotes";
import type { Tone } from "@/components/shared/tones";

export const QUOTE_STATUSES = ["draft", "sent", "accepted", "declined", "withdrawn"] as const satisfies readonly EmployerQuoteStatus[];
export const QUOTE_LINE_KINDS = ["per_worker", "fixed"] as const satisfies readonly EmployerQuoteLineKind[];
export const QUOTE_MAX_LINES = 20;
export const QUOTE_LIMITS = { title: 160, terms: 4000, taxNote: 300, internalNote: 1000, name: 120, lineLabel: 160, declineReason: 500, standardTerms: 2000 } as const;
/** Largest quote total accepted (minor units): keeps the bigint columns and invoice maths safely inside integers. */
export const QUOTE_MAX_TOTAL_MINOR = 1_000_000_000_000_000;

/** The derived status shown everywhere: "expired" = sent and past its validity date. */
export type QuoteDisplayStatus = EmployerQuoteStatus | "expired";

export const QUOTE_STATUS_LABELS: Record<QuoteDisplayStatus, string> = {
  draft: "Draft",
  sent: "Waiting for the employer",
  accepted: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrawn",
  expired: "Past its validity date",
};

export const QUOTE_STATUS_TONE: Record<QuoteDisplayStatus, Tone> = {
  draft: "neutral",
  sent: "info",
  accepted: "success",
  declined: "danger",
  withdrawn: "neutral",
  expired: "warning",
};

export const QUOTE_STATUS_FILTER_OPTIONS = (["draft", "sent", "expired", "accepted", "declined", "withdrawn"] as const).map((value) => ({ value, label: QUOTE_STATUS_LABELS[value] }));

export const QUOTE_LINE_KIND_LABELS: Record<EmployerQuoteLineKind, string> = { per_worker: "Fee per worker", fixed: "Fixed amount" };

/** Switches. Every quote page and action needs the first; the link, agreement, invoice and portal parts add theirs. */
export const QUOTES_FEATURE: FeatureKey = "commercial.quotes";
export const QUOTE_LINK_FEATURES: FeatureKey[] = ["commercial.quotes", "commercial.quote_links"];
export const QUOTE_PORTAL_FEATURES: FeatureKey[] = ["commercial.quotes", "employer.quotes"];
export const QUOTE_AGREEMENT_FEATURE: FeatureKey = "commercial.quote_agreements";
export const QUOTE_INVOICE_FEATURE: FeatureKey = "commercial.quote_invoices";
export const QUOTE_ALERT_FEATURE: FeatureKey = "commercial.quote_alerts";

export const QUOTES_ADMIN_PATH = "/admin/commercial/quotes";
export const quoteAdminPath = (id: string): string => `${QUOTES_ADMIN_PATH}/${id}`;
export const QUOTES_PORTAL_PATH = "/employer/quotes";
export const quotePortalPath = (id: string): string => `${QUOTES_PORTAL_PATH}/${id}`;

/** The sentence every quote carries (the employer pays; workers never do). */
export const WORKERS_NEVER_PAY = "Workers are never charged a placement fee by Venkat Sai Global.";

/** Sent and past the last day it can be accepted (`today` = the office's calendar date, YYYY-MM-DD). */
export function isQuoteExpired(quote: { status: EmployerQuoteStatus; validUntil: string }, today: string): boolean {
  return quote.status === "sent" && quote.validUntil < today;
}

export function displayStatus(quote: { status: EmployerQuoteStatus; validUntil: string }, today: string): QuoteDisplayStatus {
  return isQuoteExpired(quote, today) ? "expired" : quote.status;
}

/** Can the employer accept or decline it now? */
export function isOpenForAnswer(quote: { status: EmployerQuoteStatus; validUntil: string }, today: string): boolean {
  return quote.status === "sent" && !isQuoteExpired(quote, today);
}

/** workers x fee per worker, or the fixed amount. */
export function lineAmountMinor(line: { kind: EmployerQuoteLineKind; workers: number | null; unitAmountMinor: number }): number {
  return line.kind === "per_worker" ? (line.workers ?? 0) * line.unitAmountMinor : line.unitAmountMinor;
}

export function quoteTotalMinor(lines: readonly { kind: EmployerQuoteLineKind; workers: number | null; unitAmountMinor: number }[]): number {
  return lines.reduce((sum, line) => sum + lineAmountMinor(line), 0);
}

/** Workers counted on the per-worker lines. */
export function quoteWorkers(lines: readonly { kind: EmployerQuoteLineKind; workers: number | null }[]): number {
  return lines.reduce((sum, line) => sum + (line.kind === "per_worker" ? (line.workers ?? 0) : 0), 0);
}

/** 2500 → "25%", 1250 → "12.5%". */
export function percentText(basisPoints: number): string {
  return `${Number((basisPoints / 100).toFixed(2))}%`;
}

export function percentToBasisPoints(percent: number): number {
  return Math.round(percent * 100);
}

export type InvoiceLinePlan = { description: string; quantity: number; unitAmountMinor: number };

/**
 * The advance invoice's lines: each quote line at the advance share (per worker: the same workers at the share of the
 * fee per worker; fixed: one at the share of the amount), rounded to the currency's smallest unit. No advance → the
 * quote's lines in full.
 */
export function advanceInvoiceLines(
  lines: readonly { kind: EmployerQuoteLineKind; label: string; workers: number | null; unitAmountMinor: number }[],
  advanceBasisPoints: number | null,
): InvoiceLinePlan[] {
  return lines.map((line) => {
    const unit = advanceBasisPoints ? Math.round((line.unitAmountMinor * advanceBasisPoints) / 10_000) : line.unitAmountMinor;
    return {
      description: advanceBasisPoints ? `Advance ${percentText(advanceBasisPoints)}: ${line.label}` : line.label,
      quantity: line.kind === "per_worker" ? Math.max(1, line.workers ?? 1) : 1,
      unitAmountMinor: unit,
    };
  });
}

/** The calendar date (YYYY-MM-DD) in a time zone. */
export function dateInZone(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** YYYY-MM-DD plus whole days. */
export function addDaysIso(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** When a link issued at `issuedAt` stops working (quotes.link_days). */
export function linkCapAt(issuedAt: Date, linkDays: number): Date {
  return new Date(issuedAt.getTime() + linkDays * 86_400_000);
}

/** Tokens carry whole seconds: the issue instant is stored the same way so "Copy link" gives the same link. */
export function issueInstant(now: Date = new Date()): Date {
  return new Date(Math.floor(now.getTime() / 1000) * 1000);
}

/** A setting read from the database, kept inside its documented bounds. */
export function clampSetting(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

/** Decimal text of a minor-unit amount for the invoice editor ("1250.50"). */
export function minorToDecimalText(amountMinor: number, minorUnits: number): string {
  return (amountMinor / 10 ** minorUnits).toFixed(minorUnits);
}
