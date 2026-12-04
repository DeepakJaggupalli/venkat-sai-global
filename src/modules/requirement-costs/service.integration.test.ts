/**
 * Costs and invoice counting against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_costs
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_costs npx vitest run --project integration src/modules/requirement-costs
 *   node scripts/test-db.mjs vsg_test_costs --drop
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /\/vsg_(?:t|test|r)_[a-z0-9_]+/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("requirement costs service (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_t_* / vsg_r_* / vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq, inArray } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const fx = await import("@/modules/organizations/testing");
  const t = await import("./testing");
  const service = await import("./service");
  const { getRequirementMoney } = await import("./queries");
  const { requirementCostFormSchema } = await import("./schemas");

  type StaffCtx = ReturnType<typeof fx.staffContext>;
  let finance: StaffCtx;
  let colleague: StaffCtx;
  let employerA: Awaited<ReturnType<typeof t.makeOrganization>>;
  let employerB: Awaited<ReturnType<typeof t.makeOrganization>>;
  let partner: Awaited<ReturnType<typeof t.makeOrganization>>;

  const cost = (input: Record<string, unknown>) =>
    requirementCostFormSchema.parse({ category: "advertising", amount: "2500", currency: "INR", spentOn: "2026-11-15", paidTo: "Facebook ads", ...input });

  beforeAll(async () => {
    await fx.seedReferenceData();
    finance = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Finance One" }), ["commercial.reports", "commercial.payments"]);
    colleague = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Finance Two" }), ["commercial.reports", "commercial.payments"]);
    employerA = await t.makeOrganization("employer", "Gulf Builders");
    employerB = await t.makeOrganization("employer", "Desert Engineering");
    partner = await t.makeOrganization("recruitment_partner", "Partner Agency");
  });

  afterAll(async () => {
    await pool.end();
  });

  it("stores exact minor units for INR, KWD and JPY", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    const inr = await service.saveRequirementCost(finance, cost({ requirementId: req.id, amount: "1,250.50", currency: "inr" }));
    const kwd = await service.saveRequirementCost(finance, cost({ requirementId: req.id, amount: "12.345", currency: "KWD", category: "visa_processing" }));
    const jpy = await service.saveRequirementCost(finance, cost({ requirementId: req.id, amount: "1500", currency: "JPY", category: "travel" }));
    expect(inr.requirementId).toBe(req.id);
    const rows = await db.select().from(s.requirementCosts).where(inArray(s.requirementCosts.id, [inr.id, kwd.id, jpy.id]));
    expect(Object.fromEntries(rows.map((r) => [r.currency, r.amountMinor]))).toEqual({ INR: 125_050, KWD: 12_345, JPY: 1_500 });
    expect(rows.every((r) => r.createdByUserId === finance.user.id && r.spentOn === "2026-11-15")).toBe(true);
  });

  it("refuses extra decimals, unknown or inactive currencies, future dates and unknown requirements", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    await expect(service.saveRequirementCost(finance, cost({ requirementId: req.id, amount: "12.345" }))).rejects.toMatchObject({ fieldErrors: { amount: ["Use at most 2 decimal places for this currency"] } });
    await expect(service.saveRequirementCost(finance, cost({ requirementId: req.id, currency: "ZZZ" }))).rejects.toMatchObject({ fieldErrors: { currency: ["Choose a currency from the list"] } });
    await db.update(s.currencies).set({ isActive: false }).where(eq(s.currencies.code, "MNT"));
    try {
      await expect(service.saveRequirementCost(finance, cost({ requirementId: req.id, currency: "MNT" }))).rejects.toMatchObject({ fieldErrors: { currency: ["Choose a currency from the list"] } });
    } finally {
      await db.update(s.currencies).set({ isActive: true }).where(eq(s.currencies.code, "MNT"));
    }
    await expect(service.saveRequirementCost(finance, cost({ requirementId: req.id, spentOn: "2099-01-01" }))).rejects.toMatchObject({ fieldErrors: { spentOn: ["The date paid cannot be in the future"] } });
    await expect(service.saveRequirementCost(finance, cost({ requirementId: "00000000-0000-4000-8000-000000000000" }))).rejects.toMatchObject({ code: "not_found" });
    expect(await db.select().from(s.requirementCosts).where(eq(s.requirementCosts.requirementId, req.id))).toEqual([]);
  });

  it("edits only a live cost of the same requirement", async () => {
    const reqA = await t.makeRequirement({ organizationId: employerA.id });
    const reqB = await t.makeRequirement({ organizationId: employerA.id });
    const saved = await service.saveRequirementCost(finance, cost({ requirementId: reqA.id }));
    await expect(service.saveRequirementCost(finance, cost({ id: saved.id, requirementId: reqB.id, amount: "1" }))).rejects.toMatchObject({ code: "not_found" });

    await service.saveRequirementCost(finance, cost({ id: saved.id, requirementId: reqA.id, amount: "3000", paidTo: "Google ads" }));
    const [row] = await db.select().from(s.requirementCosts).where(eq(s.requirementCosts.id, saved.id));
    expect(row).toMatchObject({ amountMinor: 300_000, paidTo: "Google ads", requirementId: reqA.id });

    await service.removeRequirementCost(finance, { id: saved.id, requirementId: reqA.id });
    await expect(service.saveRequirementCost(finance, cost({ id: saved.id, requirementId: reqA.id }))).rejects.toMatchObject({ code: "not_found" });
    await expect(service.removeRequirementCost(finance, { id: saved.id, requirementId: reqA.id })).rejects.toMatchObject({ code: "not_found" });
  });

  it("links only the editor's own cost receipts, keeps an unchanged one and clears a blank one", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    const own = await fx.createFileRow({ purpose: "cost_receipt", ownerUserId: finance.user.id, mimeType: "image/png" });
    const wrongPurpose = await fx.createFileRow({ purpose: "invoice", ownerUserId: finance.user.id });
    const colleagues = await fx.createFileRow({ purpose: "cost_receipt", ownerUserId: colleague.user.id });

    await expect(service.saveRequirementCost(finance, cost({ requirementId: req.id, receiptFileId: wrongPurpose }))).rejects.toThrow(/cannot be used here/);
    await expect(service.saveRequirementCost(finance, cost({ requirementId: req.id, receiptFileId: colleagues }))).rejects.toThrow(/cannot be used here/);

    const saved = await service.saveRequirementCost(finance, cost({ requirementId: req.id, receiptFileId: own }));
    // A colleague edits the amount; the receipt uploaded by someone else stays.
    await service.saveRequirementCost(colleague, cost({ id: saved.id, requirementId: req.id, amount: "2600", receiptFileId: own }));
    let [row] = await db.select().from(s.requirementCosts).where(eq(s.requirementCosts.id, saved.id));
    expect(row).toMatchObject({ receiptFileId: own, amountMinor: 260_000 });

    await service.saveRequirementCost(colleague, cost({ id: saved.id, requirementId: req.id, amount: "2600", receiptFileId: "" }));
    [row] = await db.select().from(s.requirementCosts).where(eq(s.requirementCosts.id, saved.id));
    expect(row!.receiptFileId).toBeNull();
  });

  it("removes a cost softly: the row stays, the money no longer counts", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    const keep = await service.saveRequirementCost(finance, cost({ requirementId: req.id, amount: "2500" }));
    const drop = await service.saveRequirementCost(finance, cost({ requirementId: req.id, amount: "1000", category: "medical", paidTo: "Apollo Clinic" }));
    await service.removeRequirementCost(finance, { id: drop.id, requirementId: req.id });

    const [removed] = await db.select().from(s.requirementCosts).where(eq(s.requirementCosts.id, drop.id));
    expect(removed!.deletedAt).toBeInstanceOf(Date);
    const money = await getRequirementMoney(finance, req.id);
    expect(money!.costs.map((c) => c.id)).toEqual([keep.id]);
    expect(money!.profit).toEqual([expect.objectContaining({ currency: "INR", costsMinor: 250_000, profitMinor: -250_000, marginBasisPoints: null })]);
  });

  it("lets readers read and writers write, nobody else", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    const readerOnly = fx.staffContext(finance.user, ["commercial.reports"]);
    const writerOnly = fx.staffContext(finance.user, ["commercial.payments"]);
    await expect(service.saveRequirementCost(readerOnly, cost({ requirementId: req.id }))).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.linkRequirementInvoice(readerOnly, { requirementId: req.id, invoiceId: req.id })).rejects.toMatchObject({ code: "forbidden" });
    await expect(getRequirementMoney(writerOnly, req.id)).rejects.toMatchObject({ code: "forbidden" });
    expect(await getRequirementMoney(readerOnly, req.id)).toMatchObject({ requirement: { id: req.id }, costs: [] });
  });

  it("audits every change without the payee or the note", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    const saved = await service.saveRequirementCost(finance, cost({ requirementId: req.id, paidTo: "Dr Secret Name", note: "Private remark" }));
    await service.saveRequirementCost(finance, cost({ id: saved.id, requirementId: req.id, amount: "100", paidTo: "Dr Secret Name", note: "Private remark" }));
    await service.removeRequirementCost(finance, { id: saved.id, requirementId: req.id });
    const invoice = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 1_000_000 });
    await service.linkRequirementInvoice(finance, { requirementId: req.id, invoiceId: invoice.id });
    await service.unlinkRequirementInvoice(finance, { requirementId: req.id, invoiceId: invoice.id });

    const costLogs = await db.select().from(s.auditLogs).where(eq(s.auditLogs.entityId, saved.id));
    expect(costLogs.map((l) => l.action).sort()).toEqual(["requirement_cost.created", "requirement_cost.removed", "requirement_cost.updated"]);
    expect(costLogs.find((l) => l.action === "requirement_cost.updated")!.metadata).toMatchObject({ requirementId: req.id, amountMinor: 10_000, currency: "INR", changed: ["amountMinor"] });
    const linkLogs = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityType, "requirement_request"), eq(s.auditLogs.entityId, req.id)));
    expect(linkLogs.map((l) => l.action).sort()).toEqual(["requirement_invoice.linked", "requirement_invoice.unlinked"]);
    expect(linkLogs[0]!.metadata).toMatchObject({ invoiceId: invoice.id, invoiceCode: invoice.code });
    expect(JSON.stringify([...costLogs, ...linkLogs])).not.toMatch(/Secret Name|Private remark/);
  });

  it("counts only issued invoices to the requirement's own employer", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    const link = (invoiceId: string) => service.linkRequirementInvoice(finance, { requirementId: req.id, invoiceId });
    const issued = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 1_000_000 });
    const draft = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 1, status: "draft" });
    const voided = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 1, status: "void" });
    const credit = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 1, documentType: "credit_note", originalInvoiceId: issued.id });
    const partnerInvoice = await t.makeDocument({ organizationId: partner.id, currency: "INR", netMinor: 1 });
    const otherEmployer = await t.makeDocument({ organizationId: employerB.id, currency: "INR", netMinor: 1 });

    await expect(link(draft.id)).rejects.toThrow(/Issue the invoice/);
    await expect(link(voided.id)).rejects.toThrow(/void invoice/);
    await expect(link(credit.id)).rejects.toThrow(/Credit notes count with their invoice/);
    await expect(link(partnerInvoice.id)).rejects.toThrow(/Only invoices to employers/);
    await expect(link(otherEmployer.id)).rejects.toThrow(/another employer/);
    await expect(link("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ code: "not_found" });
    await link(issued.id);

    const rows = await db.select().from(s.requirementInvoices).where(eq(s.requirementInvoices.requirementId, req.id));
    expect(rows).toEqual([expect.objectContaining({ invoiceId: issued.id, linkedByUserId: finance.user.id })]);
  });

  it("holds a public-form requirement to the employer of its first counted invoice", async () => {
    const req = await t.makeRequirement({ organizationId: null });
    const first = await t.makeDocument({ organizationId: employerB.id, currency: "AED", netMinor: 100_000 });
    const second = await t.makeDocument({ organizationId: employerB.id, currency: "AED", netMinor: 50_000 });
    const other = await t.makeDocument({ organizationId: employerA.id, currency: "AED", netMinor: 10_000 });
    await service.linkRequirementInvoice(finance, { requirementId: req.id, invoiceId: first.id });
    await service.linkRequirementInvoice(finance, { requirementId: req.id, invoiceId: second.id });
    await expect(service.linkRequirementInvoice(finance, { requirementId: req.id, invoiceId: other.id })).rejects.toThrow(/one employer only/);

    const money = await getRequirementMoney(finance, req.id);
    expect(money).toMatchObject({ invoiceOrganizationId: employerB.id, employerName: employerB.name });
  });

  it("counts an invoice for one requirement only and names the one it counts for", async () => {
    const reqA = await t.makeRequirement({ organizationId: employerA.id });
    const reqB = await t.makeRequirement({ organizationId: employerA.id });
    const invoice = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 500_000 });
    await service.linkRequirementInvoice(finance, { requirementId: reqA.id, invoiceId: invoice.id });
    await expect(service.linkRequirementInvoice(finance, { requirementId: reqB.id, invoiceId: invoice.id })).rejects.toThrow(`Invoice ${invoice.code} already counts for ${reqA.code}.`);
    await expect(service.linkRequirementInvoice(finance, { requirementId: reqA.id, invoiceId: invoice.id })).rejects.toThrow(`already counts for ${reqA.code}`);
  });

  it("gives exactly one row and one friendly error when two people count the same invoice at once", async () => {
    const reqA = await t.makeRequirement({ organizationId: employerA.id });
    const reqB = await t.makeRequirement({ organizationId: employerA.id });
    const invoice = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 700_000 });
    const results = await Promise.allSettled([
      service.linkRequirementInvoice(finance, { requirementId: reqA.id, invoiceId: invoice.id }),
      service.linkRequirementInvoice(colleague, { requirementId: reqB.id, invoiceId: invoice.id }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0]!.reason.message)).toMatch(new RegExp(`^Invoice ${invoice.code} already counts for VSG-REQ-`));
    expect(await db.select().from(s.requirementInvoices).where(eq(s.requirementInvoices.invoiceId, invoice.id))).toHaveLength(1);
  });

  it("stops counting an invoice, and refuses to stop counting one that is not counted", async () => {
    const req = await t.makeRequirement({ organizationId: employerA.id });
    const invoice = await t.makeDocument({ organizationId: employerA.id, currency: "INR", netMinor: 900_000 });
    await service.linkRequirementInvoice(finance, { requirementId: req.id, invoiceId: invoice.id });
    await service.unlinkRequirementInvoice(finance, { requirementId: req.id, invoiceId: invoice.id });
    expect(await db.select().from(s.requirementInvoices).where(eq(s.requirementInvoices.invoiceId, invoice.id))).toEqual([]);
    await expect(service.unlinkRequirementInvoice(finance, { requirementId: req.id, invoiceId: invoice.id })).rejects.toMatchObject({ code: "not_found" });
    const [stillThere] = await db.select({ status: s.invoices.status }).from(s.invoices).where(eq(s.invoices.id, invoice.id));
    expect(stillThere).toEqual({ status: "issued" });
  });
});
