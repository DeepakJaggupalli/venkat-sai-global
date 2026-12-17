"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { OFFICE_EXPENSES_FEATURE, OFFICE_EXPENSES_PATH, OFFICE_EXPENSES_PERMISSION } from "./rules";
import { officeExpenseFormSchema, officeExpenseRemoveSchema } from "./schemas";
import { removeOfficeExpense, saveOfficeExpense } from "./service";

/** Server Actions of the office expense book: switch → owner permission → service (which checks again) → refresh. */

async function authorize() {
  await assertFeature(OFFICE_EXPENSES_FEATURE);
  return requireStaff(OFFICE_EXPENSES_PERMISSION);
}

export const saveOfficeExpenseAction = createFormAction(officeExpenseFormSchema, async (input) => {
  const ctx = await authorize();
  const saved = await saveOfficeExpense(ctx, input);
  revalidatePath(OFFICE_EXPENSES_PATH);
  const what = input.kind === "petty_cash_in" ? "Cash into petty cash" : "Expense";
  return ok(saved, input.id ? `${what} updated.` : `${what} added.`);
});

export const removeOfficeExpenseAction = createAction(officeExpenseRemoveSchema, async (input) => {
  const ctx = await authorize();
  await removeOfficeExpense(ctx, input);
  revalidatePath(OFFICE_EXPENSES_PATH);
  return ok(undefined, "Entry removed.");
});
