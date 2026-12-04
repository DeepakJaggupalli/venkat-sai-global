"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { REQUIREMENT_COSTS_FEATURE, REQUIREMENT_COSTS_WRITE } from "./rules";
import { requirementCostFormSchema, requirementCostRemoveSchema, requirementInvoiceLinkSchema } from "./schemas";
import { linkRequirementInvoice, removeRequirementCost, saveRequirementCost, unlinkRequirementInvoice } from "./service";

/**
 * Server Actions for costs and profit per requirement: switch → staff permission → service (which checks again) →
 * refresh the requirement page, the finance page and the report.
 */

async function authorize() {
  await assertFeature(REQUIREMENT_COSTS_FEATURE);
  return requireStaff(REQUIREMENT_COSTS_WRITE);
}

function revalidateMoney(requirementId: string): void {
  revalidatePath(`/admin/requirements/${requirementId}`);
  revalidatePath("/admin/commercial/profit", "layout");
}

export const saveRequirementCostAction = createFormAction(requirementCostFormSchema, async (input) => {
  const ctx = await authorize();
  const saved = await saveRequirementCost(ctx, input);
  revalidateMoney(saved.requirementId);
  return ok(saved, input.id ? "Cost updated." : "Cost added.");
});

export const removeRequirementCostAction = createAction(requirementCostRemoveSchema, async (input) => {
  const ctx = await authorize();
  await removeRequirementCost(ctx, input);
  revalidateMoney(input.requirementId);
  return ok(undefined, "Cost removed.");
});

export const linkRequirementInvoiceAction = createFormAction(requirementInvoiceLinkSchema, async (input) => {
  const ctx = await authorize();
  await linkRequirementInvoice(ctx, input);
  revalidateMoney(input.requirementId);
  return ok(undefined, "Invoice counted for this requirement.");
});

export const unlinkRequirementInvoiceAction = createAction(requirementInvoiceLinkSchema, async (input) => {
  const ctx = await authorize();
  await unlinkRequirementInvoice(ctx, input);
  revalidateMoney(input.requirementId);
  return ok(undefined, "Invoice removed from this requirement.");
});
