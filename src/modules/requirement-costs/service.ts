import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { currencies, invoices, organizations, requirementCosts, requirementInvoices, requirementRequests } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { invalidState, isUniqueViolation, notFound } from "@/modules/commercial/errors";
import { requireUploadedFile } from "@/modules/files";
import type { StaffContext } from "@/modules/identity/authz";
import { todayInZone } from "@/modules/training/rules";

import { assertCostsStaff, platformZone } from "./access";
import { checkSpentOn, invoiceLinkProblem, parseCostAmount, REQUIREMENT_COSTS_WRITE } from "./rules";
import type { RequirementCostFormInput, RequirementCostRemoveInput, RequirementInvoiceLinkInput } from "./schemas";

/**
 * Writes for costs and profit per requirement (commercial.payments). Costs are business records: edits and removals
 * are audited and a removed cost keeps its row (deletedAt). Audit metadata never holds "paid to" or the note, which
 * can name a person.
 */

const INVOICE_LINK_UQ = "requirement_invoices_invoice_uq";

function fieldError(field: string, message: string): ActionError {
  return new ActionError(message, { fieldErrors: { [field]: [message] } });
}

async function findRequirement(tx: DbOrTx, id: string, opts: { lock?: boolean } = {}) {
  const query = tx.select({ id: requirementRequests.id, code: requirementRequests.code, organizationId: requirementRequests.organizationId }).from(requirementRequests).where(eq(requirementRequests.id, id));
  const [row] = opts.lock ? await query.for("update").limit(1) : await query.limit(1);
  return row ?? null;
}

/** Add a cost to a requirement, or edit one of its costs (`id`). */
export async function saveRequirementCost(ctx: StaffContext, input: RequirementCostFormInput): Promise<{ id: string; requirementId: string }> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_WRITE);
  return db.transaction(async (tx) => {
    const requirement = await findRequirement(tx, input.requirementId);
    if (!requirement) throw notFound("Requirement");

    const [currency] = await tx.select({ code: currencies.code, minorUnits: currencies.minorUnits, isActive: currencies.isActive }).from(currencies).where(eq(currencies.code, input.currency)).limit(1);
    if (!currency?.isActive) throw fieldError("currency", "Choose a currency from the list");
    const amount = parseCostAmount(input.amount, currency.minorUnits);
    if (!amount.ok) throw fieldError("amount", amount.error);
    const dateProblem = checkSpentOn(input.spentOn, todayInZone(platformZone()));
    if (dateProblem) throw fieldError("spentOn", dateProblem);

    const existing = input.id
      ? ((
          await tx
            .select()
            .from(requirementCosts)
            .where(and(eq(requirementCosts.id, input.id), eq(requirementCosts.requirementId, requirement.id), isNull(requirementCosts.deletedAt)))
            .for("update")
            .limit(1)
        )[0] ?? null)
      : null;
    if (input.id && !existing) throw notFound("Cost");

    // A receipt already on the cost stays valid when someone else edits it; a new one must be the editor's own upload.
    let receiptFileId: string | null = null;
    if (input.receiptFileId) {
      if (input.receiptFileId !== existing?.receiptFileId) await requireUploadedFile(input.receiptFileId, { purposes: ["cost_receipt"], ownerUserId: ctx.user.id }, tx);
      receiptFileId = input.receiptFileId;
    }

    const values = {
      category: input.category,
      amountMinor: amount.minor,
      currency: currency.code,
      spentOn: input.spentOn,
      paidTo: input.paidTo,
      note: input.note ?? null,
      receiptFileId,
    };
    const facts = { requirementId: requirement.id, category: values.category, amountMinor: values.amountMinor, currency: values.currency, spentOn: values.spentOn, hasReceipt: Boolean(receiptFileId) };

    if (existing) {
      const changed = (Object.keys(values) as (keyof typeof values)[]).filter((key) => values[key] !== existing[key]);
      if (changed.length) await tx.update(requirementCosts).set({ ...values, updatedAt: new Date() }).where(eq(requirementCosts.id, existing.id));
      await audit({ action: "requirement_cost.updated", entityType: "requirement_cost", entityId: existing.id, organizationId: requirement.organizationId, metadata: { ...facts, changed }, tx });
      return { id: existing.id, requirementId: requirement.id };
    }

    const [created] = await tx
      .insert(requirementCosts)
      .values({ ...values, requirementId: requirement.id, createdByUserId: ctx.user.id })
      .returning({ id: requirementCosts.id });
    await audit({ action: "requirement_cost.created", entityType: "requirement_cost", entityId: created!.id, organizationId: requirement.organizationId, metadata: facts, tx });
    return { id: created!.id, requirementId: requirement.id };
  });
}

/** Remove a cost: it stops counting everywhere; the row stays for the audit trail. */
export async function removeRequirementCost(ctx: StaffContext, input: RequirementCostRemoveInput): Promise<void> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_WRITE);
  await db.transaction(async (tx) => {
    const now = new Date();
    const [removed] = await tx
      .update(requirementCosts)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(requirementCosts.id, input.id), eq(requirementCosts.requirementId, input.requirementId), isNull(requirementCosts.deletedAt)))
      .returning();
    if (!removed) throw notFound("Cost");
    const requirement = await findRequirement(tx, removed.requirementId);
    await audit({
      action: "requirement_cost.removed",
      entityType: "requirement_cost",
      entityId: removed.id,
      organizationId: requirement?.organizationId ?? null,
      metadata: { requirementId: removed.requirementId, category: removed.category, amountMinor: removed.amountMinor, currency: removed.currency, spentOn: removed.spentOn, hasReceipt: Boolean(removed.receiptFileId) },
      tx,
    });
  });
}

/** "Invoice VSG/2627/000123 already counts for VSG-REQ-000045." */
async function alreadyCountedMessage(invoiceId: string, tx: DbOrTx = db): Promise<string | null> {
  const [row] = await tx
    .select({ invoiceCode: invoices.code, requirementCode: requirementRequests.code })
    .from(requirementInvoices)
    .innerJoin(invoices, eq(invoices.id, requirementInvoices.invoiceId))
    .innerJoin(requirementRequests, eq(requirementRequests.id, requirementInvoices.requirementId))
    .where(eq(requirementInvoices.invoiceId, invoiceId))
    .limit(1);
  if (!row) return null;
  return `${row.invoiceCode ? `Invoice ${row.invoiceCode}` : "This invoice"} already counts for ${row.requirementCode}.`;
}

/** Count an issued employer invoice (and the credit notes against it) towards a requirement's revenue. */
export async function linkRequirementInvoice(ctx: StaffContext, input: RequirementInvoiceLinkInput): Promise<void> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_WRITE);
  try {
    await db.transaction(async (tx) => {
      // Locked so two invoices of different employers cannot both become the first one of a public-form request.
      const requirement = await findRequirement(tx, input.requirementId, { lock: true });
      if (!requirement) throw notFound("Requirement");
      const [invoice] = await tx
        .select({ id: invoices.id, code: invoices.code, documentType: invoices.documentType, status: invoices.status, organizationId: invoices.organizationId, organizationType: organizations.type })
        .from(invoices)
        .leftJoin(organizations, eq(organizations.id, invoices.organizationId))
        .where(eq(invoices.id, input.invoiceId))
        .limit(1);
      if (!invoice) throw notFound("Invoice");
      const counted = await alreadyCountedMessage(invoice.id, tx);
      if (counted) throw invalidState(counted);
      const linked = await tx
        .select({ organizationId: invoices.organizationId })
        .from(requirementInvoices)
        .innerJoin(invoices, eq(invoices.id, requirementInvoices.invoiceId))
        .where(eq(requirementInvoices.requirementId, requirement.id))
        .orderBy(asc(requirementInvoices.createdAt), asc(requirementInvoices.id));
      const problem = invoiceLinkProblem(invoice, requirement, linked.map((l) => l.organizationId));
      if (problem) throw invalidState(problem);
      await tx.insert(requirementInvoices).values({ requirementId: requirement.id, invoiceId: invoice.id, linkedByUserId: ctx.user.id });
      await audit({
        action: "requirement_invoice.linked",
        entityType: "requirement_request",
        entityId: requirement.id,
        organizationId: invoice.organizationId,
        metadata: { invoiceId: invoice.id, invoiceCode: invoice.code },
        tx,
      });
    });
  } catch (error) {
    // Two staff counting the same invoice for different requirements at the same moment.
    if (isUniqueViolation(error, INVOICE_LINK_UQ)) throw invalidState((await alreadyCountedMessage(input.invoiceId)) ?? "This invoice already counts for another requirement.");
    throw error;
  }
}

/** Stop counting an invoice for a requirement (the invoice itself is untouched). */
export async function unlinkRequirementInvoice(ctx: StaffContext, input: RequirementInvoiceLinkInput): Promise<void> {
  assertCostsStaff(ctx, REQUIREMENT_COSTS_WRITE);
  await db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(requirementInvoices)
      .where(and(eq(requirementInvoices.requirementId, input.requirementId), eq(requirementInvoices.invoiceId, input.invoiceId)))
      .returning({ invoiceId: requirementInvoices.invoiceId });
    if (!removed) throw new ActionError("This invoice is not counted for this requirement.", { code: "not_found" });
    const [invoice] = await tx.select({ code: invoices.code, organizationId: invoices.organizationId }).from(invoices).where(eq(invoices.id, removed.invoiceId)).limit(1);
    await audit({
      action: "requirement_invoice.unlinked",
      entityType: "requirement_request",
      entityId: input.requirementId,
      organizationId: invoice?.organizationId ?? null,
      metadata: { invoiceId: removed.invoiceId, invoiceCode: invoice?.code ?? null },
      tx,
    });
  });
}
