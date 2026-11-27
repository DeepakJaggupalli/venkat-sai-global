import "server-only";

import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { toDataURL } from "qrcode";

import { BRAND } from "@/config/site";
import { db } from "@/db";
import { batches, courses, enrolments, resumeRequests, upiPayments } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { absoluteUrl } from "@/lib/env";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { markResumeRequestPaid } from "@/modules/resume-service/service";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";
import { getSetting } from "@/modules/settings";
import { generateVerificationCode } from "@/modules/training/certificates";

import { formatInr, UPI_PURPOSE_LABELS, upiDeepLink, type UpiPaymentPurpose, type UpiPaymentStatus } from "./content";

/**
 * Payments by UPI QR. Staff (commercial.payments) create a payment link; a learner can also open one for their own
 * pending Venkat Sai training fee. The payer pays in any UPI app and types the UTR; staff confirm after checking the
 * bank app, which marks the linked record paid and makes a receipt. Never for placement fees (candidates never pay
 * placement fees): the purposes are training, trade test, resume service and other services only.
 */

export type UpiPaymentRow = typeof upiPayments.$inferSelect;
const PERMISSION = "commercial.payments" as const;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export function payPath(code: string): string {
  return `/pay/${code}`;
}

export async function getUpiSettings(): Promise<{ vpa: string; payee: string }> {
  const [vpa, payee] = await Promise.all([getSetting("payments.upi_id"), getSetting("payments.upi_payee_name")]);
  return { vpa: String(vpa ?? "").trim(), payee: String(payee ?? "").trim() || BRAND.legalEntity };
}

export function isValidVpa(vpa: string): boolean {
  return /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/.test(vpa.trim());
}

export type NewPaymentInput = {
  purpose: UpiPaymentPurpose;
  description: string;
  payerName: string;
  payerPhone?: string | null;
  payerEmail?: string | null;
  amountMinor: number;
  resumeRequestId?: string | null;
  enrolmentId?: string | null;
};

async function insertPayment(input: NewPaymentInput, createdByUserId: string | null): Promise<UpiPaymentRow> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new ActionError("Enter an amount above zero.", { fieldErrors: { amount: ["Enter an amount above zero"] } });
  const [row] = await db
    .insert(upiPayments)
    .values({
      code: generateVerificationCode(),
      purpose: input.purpose,
      description: input.description,
      payerName: input.payerName,
      payerPhone: input.payerPhone || null,
      payerEmail: input.payerEmail?.toLowerCase() || null,
      amountMinor: input.amountMinor,
      currency: "INR",
      resumeRequestId: input.resumeRequestId ?? null,
      enrolmentId: input.enrolmentId ?? null,
      createdByUserId,
    })
    .returning();
  await audit({ action: "upi_payment.requested", entityType: "upi_payment", entityId: row!.id, actorUserId: createdByUserId, metadata: { purpose: row!.purpose, amountMinor: row!.amountMinor, currency: "INR" } });
  return row!;
}

export async function createPaymentRequest(ctx: StaffContext, input: NewPaymentInput): Promise<UpiPaymentRow> {
  staffOnly(ctx);
  return insertPayment(input, ctx.user.id);
}

/** A payment link for a resume request at its fixed price (INR only). Re-uses an open link. */
export async function paymentForResumeRequest(ctx: StaffContext, resumeRequestId: string): Promise<UpiPaymentRow> {
  staffOnly(ctx);
  const [r] = await db.select().from(resumeRequests).where(eq(resumeRequests.id, resumeRequestId)).limit(1);
  if (!r) throw new ActionError("Resume request not found.", { code: "not_found" });
  if (r.paidAt) throw new ActionError("This request is already paid.", { code: "invalid_state" });
  if (!r.priceAmountMinor || r.priceCurrency !== "INR") throw new ActionError("Set a price in INR for the resume service first (or create a payment link on the Payments page).", { code: "invalid_state" });
  const [open] = await db
    .select()
    .from(upiPayments)
    .where(and(eq(upiPayments.resumeRequestId, r.id), inArray(upiPayments.status, ["requested", "submitted"])))
    .limit(1);
  if (open) return open;
  return insertPayment({ purpose: "resume_service", description: `Resume service ${r.code}`, payerName: r.name, payerPhone: r.phone, payerEmail: r.email, amountMinor: r.priceAmountMinor, resumeRequestId: r.id }, ctx.user.id);
}

/** The learner's own pending Venkat Sai training fee (INR). Re-uses the open link. */
export async function paymentForOwnEnrolment(candidate: { candidateId: string; displayName: string; phone?: string | null; email?: string | null }, enrolmentId: string): Promise<UpiPaymentRow> {
  const [e] = await db
    .select({ e: enrolments, courseTitle: courses.title, organizationId: courses.organizationId, batchCode: batches.code })
    .from(enrolments)
    .innerJoin(batches, eq(batches.id, enrolments.batchId))
    .innerJoin(courses, eq(courses.id, batches.courseId))
    .where(and(eq(enrolments.id, enrolmentId), eq(enrolments.candidateId, candidate.candidateId)))
    .limit(1);
  if (!e) throw new ActionError("Enrolment not found.", { code: "not_found" });
  if (e.organizationId !== null) throw new ActionError("Pay this fee to the institution that runs the course.", { code: "invalid_state" });
  if (e.e.feeStatus !== "pending" || !e.e.feeMinor || e.e.feeCurrency !== "INR") throw new ActionError("There is no fee to pay by UPI for this course.", { code: "invalid_state" });
  const [open] = await db.select().from(upiPayments).where(and(eq(upiPayments.enrolmentId, e.e.id), inArray(upiPayments.status, ["requested", "submitted", "confirmed"]))).limit(1);
  if (open) return open;
  return insertPayment(
    { purpose: "training_fee", description: `Training fee: ${e.courseTitle} (${e.batchCode})`, payerName: candidate.displayName, payerPhone: candidate.phone, payerEmail: candidate.email, amountMinor: e.e.feeMinor, enrolmentId: e.e.id },
    null,
  );
}

export type PayerView = {
  code: string;
  description: string;
  payerName: string;
  amountLabel: string;
  amountMinor: number;
  status: UpiPaymentStatus;
  utr: string | null;
  rejectedReason: string | null;
  receiptNumber: string | null;
  confirmedAt: Date | null;
  upi: { vpa: string; payee: string; link: string; qrDataUrl: string } | null;
};

/** What the payer sees at /pay/<code>. Null when the code is unknown. */
export async function getPaymentForPayer(code: string): Promise<PayerView | null> {
  if (!/^[0-9A-Z]{12}$/.test(code)) return null;
  const [p] = await db.select().from(upiPayments).where(eq(upiPayments.code, code)).limit(1);
  if (!p) return null;
  const settings = await getUpiSettings();
  let upi: PayerView["upi"] = null;
  if (isValidVpa(settings.vpa) && (p.status === "requested" || p.status === "rejected")) {
    const link = upiDeepLink({ vpa: settings.vpa, payee: settings.payee, amountMinor: p.amountMinor, note: `${p.description} ${p.code}` });
    upi = { vpa: settings.vpa, payee: settings.payee, link, qrDataUrl: await toDataURL(link, { margin: 1, width: 260, errorCorrectionLevel: "M" }) };
  }
  return {
    code: p.code,
    description: p.description,
    payerName: p.payerName,
    amountLabel: formatInr(p.amountMinor, p.currency),
    amountMinor: p.amountMinor,
    status: p.status,
    utr: p.utr,
    rejectedReason: p.rejectedReason,
    receiptNumber: p.receiptNumber,
    confirmedAt: p.confirmedAt,
    upi,
  };
}

/** The payer says "I paid" and gives the UPI transaction reference (UTR). */
export async function submitUtr(code: string, utr: string, meta: { ipHash: string | null }): Promise<void> {
  const clean = utr.replace(/\s+/g, "").toUpperCase();
  if (!/^[0-9A-Z]{6,35}$/.test(clean)) throw new ActionError("Type the UPI transaction ID (UTR) from your payment app.", { fieldErrors: { utr: ["Type the transaction ID (usually 12 digits)"] } });
  if (!(await rateLimit(`upi-utr:${meta.ipHash ?? "unknown"}`, 10, 3600)).allowed) throw new ActionError("Too many tries. Please wait, or message us on WhatsApp.", { code: "rate_limited" });
  const [p] = await db.select().from(upiPayments).where(eq(upiPayments.code, code)).limit(1);
  if (!p) throw new ActionError("Payment link not found.", { code: "not_found" });
  if (p.status !== "requested" && p.status !== "rejected") throw new ActionError(p.status === "confirmed" ? "This payment is already confirmed." : "We already have your payment details.", { code: "invalid_state" });
  await db.update(upiPayments).set({ utr: clean, status: "submitted", submittedAt: new Date(), rejectedReason: null, updatedAt: new Date() }).where(eq(upiPayments.id, p.id));
  await audit({ action: "upi_payment.submitted", entityType: "upi_payment", entityId: p.id, actorType: "anonymous", metadata: { code: p.code } });
}

export type PaymentFilters = { status?: UpiPaymentStatus; q?: string };

export async function listPayments(ctx: StaffContext, filters: PaymentFilters, page: PageQuery): Promise<Paginated<UpiPaymentRow>> {
  staffOnly(ctx);
  const q = filters.q?.trim();
  const where = and(
    filters.status ? eq(upiPayments.status, filters.status) : undefined,
    q ? or(ilike(upiPayments.payerName, `%${q}%`), ilike(upiPayments.payerPhone, `%${q}%`), ilike(upiPayments.utr, `%${q}%`), ilike(upiPayments.receiptNumber, `%${q}%`), ilike(upiPayments.description, `%${q}%`)) : undefined,
  );
  const [rows, [{ total }]] = await Promise.all([
    db.select().from(upiPayments).where(where).orderBy(desc(upiPayments.updatedAt)).limit(page.pageSize).offset(page.offset),
    db.select({ total: count() }).from(upiPayments).where(where),
  ]);
  return paginated(rows, total, page);
}

export async function countPaymentsByStatus(): Promise<Record<UpiPaymentStatus, number>> {
  const rows = await db.select({ status: upiPayments.status, n: count() }).from(upiPayments).groupBy(upiPayments.status);
  const out: Record<UpiPaymentStatus, number> = { requested: 0, submitted: 0, confirmed: 0, rejected: 0, cancelled: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/** Staff saw the money in the bank: confirm, number the receipt, and mark the linked record paid. */
export async function confirmPayment(ctx: StaffContext, id: string, now: Date = new Date()): Promise<UpiPaymentRow> {
  staffOnly(ctx);
  const updated = await db.transaction(async (tx) => {
    const [p] = await tx.select().from(upiPayments).where(eq(upiPayments.id, id)).for("update").limit(1);
    if (!p) throw new ActionError("Payment not found.", { code: "not_found" });
    if (p.status === "confirmed") return p;
    if (p.status === "cancelled") throw new ActionError("This payment link was cancelled.", { code: "invalid_state" });
    const receiptNumber = await nextCode("RCT", { tx });
    const [row] = await tx
      .update(upiPayments)
      .set({ status: "confirmed", receiptNumber, confirmedAt: now, confirmedByUserId: ctx.user.id, rejectedReason: null, updatedAt: now })
      .where(eq(upiPayments.id, p.id))
      .returning();
    if (p.enrolmentId) {
      await tx.update(enrolments).set({ feeStatus: "paid", paymentReference: `UPI ${p.utr ?? receiptNumber}`, updatedAt: now }).where(and(eq(enrolments.id, p.enrolmentId), eq(enrolments.feeStatus, "pending")));
    }
    await audit({ action: "upi_payment.confirmed", entityType: "upi_payment", entityId: p.id, actorUserId: ctx.user.id, metadata: { receiptNumber, amountMinor: p.amountMinor, currency: p.currency }, tx });
    return row!;
  });
  if (updated.resumeRequestId) {
    try {
      await markResumeRequestPaid(ctx, { id: updated.resumeRequestId, method: "offline", reference: `UPI ${updated.utr ?? updated.receiptNumber}` });
    } catch (error) {
      logger.warn("upi: resume request could not be marked paid", { error, id: updated.resumeRequestId });
    }
  }
  return updated;
}

/** Not in the bank: the payer sees the reason and can send the transaction ID again. */
export async function rejectPayment(ctx: StaffContext, id: string, reason: string): Promise<void> {
  staffOnly(ctx);
  const [p] = await db
    .update(upiPayments)
    .set({ status: "rejected", rejectedReason: reason, updatedAt: new Date() })
    .where(and(eq(upiPayments.id, id), eq(upiPayments.status, "submitted")))
    .returning({ id: upiPayments.id });
  if (!p) throw new ActionError("Only a payment waiting for confirmation can be rejected.", { code: "invalid_state" });
  await audit({ action: "upi_payment.rejected", entityType: "upi_payment", entityId: id, actorUserId: ctx.user.id });
}

export async function cancelPayment(ctx: StaffContext, id: string): Promise<void> {
  staffOnly(ctx);
  const [p] = await db
    .update(upiPayments)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(upiPayments.id, id), inArray(upiPayments.status, ["requested", "rejected"])))
    .returning({ id: upiPayments.id });
  if (!p) throw new ActionError("Only an unpaid link can be cancelled.", { code: "invalid_state" });
  await audit({ action: "upi_payment.cancelled", entityType: "upi_payment", entityId: id, actorUserId: ctx.user.id });
}

export async function getPaymentByCode(code: string): Promise<UpiPaymentRow | null> {
  if (!/^[0-9A-Z]{12}$/.test(code)) return null;
  const [p] = await db.select().from(upiPayments).where(eq(upiPayments.code, code)).limit(1);
  return p ?? null;
}

export async function getPaymentById(ctx: StaffContext, id: string): Promise<UpiPaymentRow | null> {
  staffOnly(ctx);
  const [p] = await db.select().from(upiPayments).where(eq(upiPayments.id, id)).limit(1);
  return p ?? null;
}

/** A5 receipt for a confirmed payment. A receipt, not a tax invoice. */
export async function renderReceiptPdf(p: UpiPaymentRow): Promise<Uint8Array> {
  const seller = ((await getSetting("commercial.seller_details")) ?? {}) as { legalName?: string; address?: string };
  const doc = await PDFDocument.create();
  doc.setTitle(`Receipt ${p.receiptNumber ?? ""}`);
  doc.setAuthor(BRAND.legalEntity);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const clean = makeWinAnsiSanitizer(regular);
  const W = 419.53;
  const H = 595.28;
  const page = doc.addPage([W, H]);
  const ink = rgb(0.04, 0.04, 0.045);
  const grey = rgb(0.36, 0.36, 0.4);
  page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: rgb(0.012, 0.412, 0.631) });
  page.drawText(clean(seller.legalName || BRAND.legalEntity), { x: 32, y: H - 46, size: 12, font: bold, color: ink });
  let y = H - 62;
  for (const line of clean(seller.address || BRAND.headquarters).match(/.{1,70}(\s|$)/g) ?? []) {
    page.drawText(line.trim(), { x: 32, y, size: 8.5, font: regular, color: grey });
    y -= 11;
  }
  y -= 18;
  page.drawText("PAYMENT RECEIPT", { x: 32, y, size: 16, font: bold, color: ink });
  y -= 30;
  const rows: [string, string][] = [
    ["Receipt number", p.receiptNumber ?? "-"],
    ["Date", p.confirmedAt ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(p.confirmedAt) : "-"],
    ["Received from", p.payerName],
    ["For", `${UPI_PURPOSE_LABELS[p.purpose]}: ${p.description}`],
    ["Amount", formatInr(p.amountMinor, p.currency)],
    ["Paid by", "UPI"],
    ["UPI transaction ID", p.utr ?? "-"],
  ];
  for (const [label, value] of rows) {
    page.drawText(clean(label), { x: 32, y, size: 9, font: regular, color: grey });
    const lines = clean(value).match(/.{1,48}(\s|$)/g) ?? [clean(value)];
    for (const [i, l] of lines.entries()) page.drawText(l.trim(), { x: 150, y: y - i * 12, size: 10, font: label === "Amount" ? bold : regular, color: ink });
    y -= 12 * Math.max(1, lines.length) + 10;
  }
  y -= 10;
  page.drawLine({ start: { x: 32, y }, end: { x: W - 32, y }, thickness: 0.5, color: grey });
  y -= 16;
  page.drawText("This is a receipt for money received. It is not a tax invoice.", { x: 32, y, size: 8, font: regular, color: grey });
  page.drawText(clean(`Check: ${absoluteUrl(payPath(p.code))}`), { x: 32, y: 32, size: 7, font: regular, color: grey });
  return doc.save();
}
