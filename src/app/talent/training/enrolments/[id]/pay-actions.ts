"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { paymentForOwnEnrolment, payPath } from "@/modules/upi/service";

import { requireOnboardedCandidate } from "../../../_lib/guard";
import { assertFeature } from "@/modules/settings/feature-gate";

/** "Pay by UPI" for the learner's own pending Venkat Sai training fee: opens (or re-opens) the payment page. */
export async function payFeeByUpiAction(formData: FormData): Promise<void> {
  await assertFeature("payments.upi");
  const enrolmentId = z.uuid().parse(formData.get("enrolmentId"));
  const { user, candidate } = await requireOnboardedCandidate();
  const payment = await paymentForOwnEnrolment({ candidateId: candidate.id, displayName: user.displayName, phone: user.phone, email: user.email }, enrolmentId);
  redirect(payPath(payment.code));
}
