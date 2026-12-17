import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { currencies, officeExpenses } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { notFound } from "@/modules/commercial/errors";
import { requireUploadedFile } from "@/modules/files";
import type { StaffContext } from "@/modules/identity/authz";
import { platformZone } from "@/modules/requirement-costs/access";
import { checkSpentOn, parseCostAmount } from "@/modules/requirement-costs/rules";
import { featureOn } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

import { assertOfficeExpensesStaff } from "./access";
import { OFFICE_EXPENSES_RECEIPTS_FEATURE } from "./rules";
import type { OfficeExpenseFormInput, OfficeExpenseRemoveInput } from "./schemas";

/**
 * Writes of the office expense book (commercial.office_expenses). Entries are business records: every add, edit and
 * removal is audited, and a removed entry keeps its row (deletedAt). Audit metadata holds this entry's own facts only,
 * never "paid to" or the note (they can name a person). Receipts are the writer's own uploads (purpose
 * office_expense_receipt) and are accepted only while commercial.office_expenses_receipts is on; while it is off an
 * edit keeps the receipt the entry already has.
 */

function fieldError(field: string, message: string): ActionError {
  return new ActionError(message, { fieldErrors: { [field]: [message] } });
}

/** Add an expense or cash put into petty cash, or edit one (`id`; its kind cannot change). */
export async function saveOfficeExpense(ctx: StaffContext, input: OfficeExpenseFormInput): Promise<{ id: string }> {
  assertOfficeExpensesStaff(ctx);
  const receiptsOn = await featureOn(OFFICE_EXPENSES_RECEIPTS_FEATURE);
  return db.transaction(async (tx) => {
    const [currency] = await tx.select({ code: currencies.code, minorUnits: currencies.minorUnits, isActive: currencies.isActive }).from(currencies).where(eq(currencies.code, input.currency)).limit(1);
    if (!currency?.isActive) throw fieldError("currency", "Choose a currency from the list");
    const amount = parseCostAmount(input.amount, currency.minorUnits);
    if (!amount.ok) throw fieldError("amount", amount.error);
    const dateProblem = checkSpentOn(input.spentOn, todayInZone(platformZone()));
    if (dateProblem) throw fieldError("spentOn", dateProblem);

    const existing = input.id
      ? ((await tx.select().from(officeExpenses).where(and(eq(officeExpenses.id, input.id), isNull(officeExpenses.deletedAt))).for("update").limit(1))[0] ?? null)
      : null;
    if (input.id && (!existing || existing.kind !== input.kind)) throw notFound("Entry");

    let receiptFileId: string | null = existing?.receiptFileId ?? null;
    if (receiptsOn) {
      // A receipt already on the entry stays valid; a new one must be the writer's own upload.
      if (input.receiptFileId && input.receiptFileId !== existing?.receiptFileId) {
        await requireUploadedFile(input.receiptFileId, { purposes: ["office_expense_receipt"], ownerUserId: ctx.user.id }, tx);
      }
      receiptFileId = input.receiptFileId ?? null;
    }

    const values = {
      category: input.category ?? null,
      method: input.method ?? null,
      amountMinor: amount.minor,
      currency: currency.code,
      spentOn: input.spentOn,
      paidTo: input.paidTo ?? null,
      note: input.note ?? null,
      receiptFileId,
    };
    const facts = { kind: input.kind, category: values.category, method: values.method, amountMinor: values.amountMinor, currency: values.currency, spentOn: values.spentOn, hasReceipt: Boolean(receiptFileId) };

    if (existing) {
      const changed = (Object.keys(values) as (keyof typeof values)[]).filter((key) => values[key] !== existing[key]);
      if (changed.length) await tx.update(officeExpenses).set({ ...values, updatedByUserId: ctx.user.id, updatedAt: new Date() }).where(eq(officeExpenses.id, existing.id));
      await audit({ action: "office_expense.updated", entityType: "office_expense", entityId: existing.id, metadata: { ...facts, changed }, tx });
      return { id: existing.id };
    }

    const [created] = await tx
      .insert(officeExpenses)
      .values({ ...values, kind: input.kind, createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
      .returning({ id: officeExpenses.id });
    await audit({ action: "office_expense.created", entityType: "office_expense", entityId: created!.id, metadata: facts, tx });
    return { id: created!.id };
  });
}

/** Remove an entry: it stops counting everywhere; the row stays for the audit trail. */
export async function removeOfficeExpense(ctx: StaffContext, input: OfficeExpenseRemoveInput): Promise<void> {
  assertOfficeExpensesStaff(ctx);
  await db.transaction(async (tx) => {
    const now = new Date();
    const [removed] = await tx
      .update(officeExpenses)
      .set({ deletedAt: now, updatedAt: now, updatedByUserId: ctx.user.id })
      .where(and(eq(officeExpenses.id, input.id), isNull(officeExpenses.deletedAt)))
      .returning();
    if (!removed) throw notFound("Entry");
    await audit({
      action: "office_expense.removed",
      entityType: "office_expense",
      entityId: removed.id,
      metadata: { kind: removed.kind, category: removed.category, method: removed.method, amountMinor: removed.amountMinor, currency: removed.currency, spentOn: removed.spentOn, hasReceipt: Boolean(removed.receiptFileId) },
      tx,
    });
  });
}
