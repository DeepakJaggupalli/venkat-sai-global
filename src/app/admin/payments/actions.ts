"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ActionError, createAction, createFormAction, ok } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { f } from "@/lib/validation";
import { audit } from "@/modules/audit";
import { requireStaff } from "@/modules/identity/authz";
import { setSetting } from "@/modules/settings";
import { assertFeature } from "@/modules/settings/feature-gate";
import { PAYMENTS_ADMIN_PATH, UPI_PAYMENT_PURPOSES } from "@/modules/upi/content";
import { cancelPayment, confirmPayment, createPaymentRequest, getPaymentById, isValidVpa, paymentForResumeRequest, payPath, rejectPayment } from "@/modules/upi/service";

const PERMISSION = "commercial.payments" as const;

function refresh() {
  revalidatePath(PAYMENTS_ADMIN_PATH);
  revalidatePath("/admin");
}

export const createPaymentAction = createFormAction(
  z.object({
    purpose: f.enumOf(UPI_PAYMENT_PURPOSES),
    description: f.text({ max: 200, label: "What it is for" }),
    payerName: f.text({ max: 120, label: "Name" }),
    payerPhone: f.optionalPhone(),
    payerEmail: f.optionalEmail(),
    amount: f.amount(),
  }),
  async ({ amount, ...input }) => {
    const ctx = await requireStaff(PERMISSION);
    await assertFeature("payments.upi");
    const row = await createPaymentRequest(ctx, { ...input, amountMinor: Math.round(amount * 100) });
    refresh();
    return ok({ id: row.id }, "Payment link created. Copy it or send it on WhatsApp from the list.");
  },
);

export const confirmPaymentAction = createAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const ctx = await requireStaff(PERMISSION);
  await assertFeature("payments.upi");
  const row = await confirmPayment(ctx, id);
  refresh();
  if (row.resumeRequestId) revalidatePath(`/admin/resume-requests/${row.resumeRequestId}`);
  return ok(undefined, `Confirmed. Receipt ${row.receiptNumber} is ready for the payer.`);
});

export const rejectPaymentAction = createFormAction(z.object({ id: f.uuid(), reason: f.text({ max: 300, label: "Reason" }) }), async ({ id, reason }) => {
  const ctx = await requireStaff(PERMISSION);
  await assertFeature("payments.upi");
  await rejectPayment(ctx, id, reason);
  refresh();
  return ok(undefined, "Marked as not found. The payer sees your reason and can send the transaction ID again.");
});

export const cancelPaymentAction = createAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const ctx = await requireStaff(PERMISSION);
  await assertFeature("payments.upi");
  await cancelPayment(ctx, id);
  refresh();
  return ok(undefined, "Payment link cancelled.");
});

/** Copy / WhatsApp the payer link of one payment. */
export const paymentLinkAction = createAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const ctx = await requireStaff(PERMISSION);
  await assertFeature("payments.upi");
  const p = await getPaymentById(ctx, id);
  if (!p) throw new ActionError("Payment not found.", { code: "not_found" });
  return ok({ url: absoluteUrl(payPath(p.code)), expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString() }, "Payment link copied.");
});

/** A UPI payment link for a resume request at its price (from the resume request page). */
export const resumePaymentLinkAction = createAction(z.object({ resumeRequestId: z.uuid() }), async ({ resumeRequestId }) => {
  const ctx = await requireStaff(PERMISSION);
  await assertFeature("payments.upi");
  const p = await paymentForResumeRequest(ctx, resumeRequestId);
  refresh();
  return ok({ url: absoluteUrl(payPath(p.code)), expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString() }, "UPI payment link copied.");
});

export const saveUpiSettingsAction = createFormAction(z.object({ vpa: f.text({ max: 100, label: "UPI ID" }), payee: f.text({ max: 120, label: "Name" }) }), async ({ vpa, payee }) => {
  const ctx = await requireStaff(["commercial.payments", "settings.manage"]);
  await assertFeature("payments.upi");
  const clean = vpa.trim();
  if (!isValidVpa(clean)) throw new ActionError("That does not look like a UPI ID (name@bank).", { fieldErrors: { vpa: ["Use the form name@bank, e.g. venkatsai@okaxis"] } });
  await setSetting("payments.upi_id", clean, ctx.user.id);
  await setSetting("payments.upi_payee_name", payee.trim(), ctx.user.id);
  await audit({ action: "settings.updated", entityType: "platform_setting", entityId: "payments.upi_id", actorUserId: ctx.user.id, metadata: { group: "Payments" } });
  refresh();
  return ok(undefined, "UPI details saved. Payment pages now show your QR code.");
});
