/**
 * Profit figures and the report SQL against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_costs
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_costs npx vitest run --project integration src/modules/requirement-costs
 *   node scripts/test-db.mjs vsg_test_costs --drop
 *
 * The report reads every row in the database, so each case uses its own employer (org filter) or compares a rarely used
 * currency (MNT, ZMW) with a baseline read first; totals-equal-rows checks hold for any database contents.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /\/vsg_(?:t|test|r)_[a-z0-9_]+/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("requirement costs queries (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_t_* / vsg_r_* / vsg_test_* database", () => undefined);
    return;
  }

  const { eq } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const fx = await import("@/modules/organizations/testing");
  const { PAYABLE_STATUSES } = await import("@/modules/commercial/invoices");
  const t = await import("./testing");
  const service = await import("./service");
  const q = await import("./queries");
  const { OPEN_INVOICE_STATUSES, totalsByCurrency } = await import("./profit");

  type StaffCtx = ReturnType<typeof fx.staffContext>;
  let finance: StaffCtx;

  /** A cost row written directly (any date, no service checks): the report only reads. */
  async function addCost(requirementId: string, currency: string, amountMinor: number, spentOn: string, over: Partial<typeof s.requirementCosts.$inferInsert> = {}) {
    const [row] = await db
      .insert(s.requirementCosts)
      .values({ requirementId, currency, amountMinor, spentOn, category: "advertising", paidTo: "Test vendor", createdByUserId: finance.user.id, ...over })
      .returning();
    return row!;
  }

  const link = (requirementId: string, invoiceId: string) => service.linkRequirementInvoice(finance, { requirementId, invoiceId });

  beforeAll(async () => {
    await fx.seedReferenceData();
    finance = fx.staffContext(await fx.createUser({ isStaff: true, displayName: "Finance Reader" }), ["commercial.reports", "commercial.payments", "commercial.view"]);
  });

  afterAll(async () => {
    await pool.end();
  });

  it("keeps its open-invoice list equal to the commercial module's", () => {
    expect([...OPEN_INVOICE_STATUSES]).toEqual([...PAYABLE_STATUSES]);
  });

  it("works out profit per currency for one requirement, credit notes included and void invoices listed but not counted", async () => {
    const org = await t.makeOrganization("employer", "Money Employer");
    const req = await t.makeRequirement({ organizationId: org.id });
    const kept = await service.saveRequirementCost(finance, {
      requirementId: req.id,
      category: "advertising",
      amount: "2500",
      currency: "INR",
      spentOn: "2026-11-20",
      paidTo: "Facebook ads",
    });
    const removed = await service.saveRequirementCost(finance, { requirementId: req.id, category: "medical", amount: "1000", currency: "INR", spentOn: "2026-11-21", paidTo: "Apollo Clinic" });
    await service.removeRequirementCost(finance, { id: removed.id, requirementId: req.id });

    const aed = await t.makeDocument({ organizationId: org.id, currency: "AED", netMinor: 450_000, taxMinor: 22_500, amountPaidMinor: 100_000, status: "partially_paid" });
    await t.makeDocument({ organizationId: org.id, currency: "AED", netMinor: 50_000, taxMinor: 2_500, documentType: "credit_note", originalInvoiceId: aed.id });
    const later = await t.makeDocument({ organizationId: org.id, currency: "AED", netMinor: 999_999 });
    await link(req.id, aed.id);
    await link(req.id, later.id);
    await db.update(s.invoices).set({ status: "void", voidedAt: new Date() }).where(eq(s.invoices.id, later.id));

    const money = await q.getRequirementMoney(finance, req.id);
    expect(money!.costs.map((c) => c.id)).toEqual([kept.id]);
    expect(money!.costs[0]).toMatchObject({ category: "advertising", amountMinor: 250_000, currency: "INR", createdByName: "Finance Reader", receipt: null });
    expect(money!.invoices.map((i) => [i.id, i.status, i.netMinor, i.creditedMinor])).toEqual([
      [aed.id, "partially_paid", 450_000, 50_000],
      [later.id, "void", 999_999, 0],
    ]);
    expect(money!.profit).toEqual([
      { currency: "AED", revenueMinor: 400_000, costsMinor: 0, profitMinor: 400_000, marginBasisPoints: 10_000, collectedMinor: 100_000, toCollectMinor: 372_500 },
      { currency: "INR", revenueMinor: 0, costsMinor: 250_000, profitMinor: -250_000, marginBasisPoints: null, collectedMinor: 0, toCollectMinor: 0 },
    ]);
    expect(money!.costTotals).toEqual([{ currency: "INR", amountMinor: 250_000 }]);
    expect(money).toMatchObject({ employerName: org.name, invoiceOrganizationId: org.id });
    expect(await q.getRequirementMoney(finance, "not-a-uuid")).toBeNull();
    expect(await q.getRequirementMoney(finance, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("offers only uncounted, issued invoices of the employer", async () => {
    const org = await t.makeOrganization("employer", "Picker Employer");
    const req = await t.makeRequirement({ organizationId: org.id });
    const open = await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 1_000_000 });
    const counted = await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 2 });
    await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 3, status: "draft" });
    await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 4, status: "void" });
    await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 5, documentType: "credit_note", originalInvoiceId: open.id });
    await link(req.id, counted.id);
    const options = await q.listLinkableInvoiceOptions(finance, org.id);
    expect(options.map((o) => o.value)).toEqual([open.id]);
    expect(options[0]!.label).toMatch(new RegExp(`^${open.code} · ${org.name} · .+ · ₹10,000.00 before tax$`));
    await expect(q.listLinkableInvoiceOptions(fx.staffContext(finance.user, ["commercial.reports"]), org.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("offers uncounted invoices of every employer, and no partner invoices, to the report's Count an invoice", async () => {
    const first = await t.makeOrganization("employer", "Any Picker Employer");
    const second = await t.makeOrganization("employer", "Any Picker Employer");
    const partner = await t.makeOrganization("recruitment_partner", "Any Picker Partner");
    const ofFirst = await t.makeDocument({ organizationId: first.id, currency: "INR", netMinor: 7 });
    const ofSecond = await t.makeDocument({ organizationId: second.id, currency: "INR", netMinor: 8 });
    const ofPartner = await t.makeDocument({ organizationId: partner.id, currency: "INR", netMinor: 9 });
    const values = (await q.listLinkableInvoiceOptions(finance, null)).map((o) => o.value);
    expect(values).toEqual(expect.arrayContaining([ofFirst.id, ofSecond.id]));
    expect(values).not.toContain(ofPartner.id);
  });

  it("counts costs by the date paid and invoices by their issue date in India, by requirement", async () => {
    const org = await t.makeOrganization("employer", "Period Employer");
    const req = await t.makeRequirement({ organizationId: org.id });
    await addCost(req.id, "INR", 100_000, "2026-11-30");
    await addCost(req.id, "INR", 40_000, "2026-12-02");
    // 20:00 UTC on 30 November is 1 December in India.
    const invoice = await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 500_000, taxMinor: 90_000, issuedAt: new Date("2026-11-30T20:00:00.000Z") });
    await link(req.id, invoice.id);
    const uncounted = await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 70_000, issuedAt: new Date("2026-12-10T05:00:00.000Z") });
    await t.makeDocument({ organizationId: org.id, currency: "INR", netMinor: 1, issuedAt: new Date("2026-11-30T18:00:00.000Z") });

    const report = await q.getRequirementProfitReport(finance, { from: "2026-12-01", to: "2026-12-31", org: org.id });
    expect(report.truncated).toBe(false);
    expect(report.rows).toEqual([
      expect.objectContaining({ requirementId: req.id, code: req.code, employerName: org.name, organizationId: org.id, currency: "INR", revenueMinor: 500_000, costsMinor: 40_000, profitMinor: 460_000, toCollectMinor: 590_000 }),
      expect.objectContaining({ requirementId: null, currency: "INR", revenueMinor: uncounted.subtotalMinor, costsMinor: 0 }),
    ]);
    expect(report.totals).toEqual(totalsByCurrency(report.rows));

    const anyTime = await q.getRequirementProfitReport(finance, { org: org.id });
    expect(anyTime.rows.find((r) => r.requirementId === req.id)).toMatchObject({ costsMinor: 140_000 });
    expect(anyTime.rows.find((r) => r.requirementId === null)).toMatchObject({ revenueMinor: 70_001 });
  });

  it("keeps partner and individual invoices out of the uncounted row, and credit notes with their counted invoice", async () => {
    const employer = await t.makeOrganization("employer", "Uncounted Employer");
    const partner = await t.makeOrganization("recruitment_partner", "Uncounted Partner");
    const person = await fx.createUser({ displayName: "Individual Buyer" });
    const before = await q.getRequirementProfitReport(finance, {});
    const uncountedBefore = before.rows.find((r) => r.requirementId === null && r.currency === "MNT")?.revenueMinor ?? 0;
    const totalBefore = before.totals.find((r) => r.currency === "MNT")?.revenueMinor ?? 0;
    const req = await t.makeRequirement({ organizationId: employer.id });
    const counted = await t.makeDocument({ organizationId: employer.id, currency: "MNT", netMinor: 900_000 });
    await link(req.id, counted.id);
    await t.makeDocument({ organizationId: employer.id, currency: "MNT", netMinor: 100_000, documentType: "credit_note", originalInvoiceId: counted.id });
    await t.makeDocument({ organizationId: employer.id, currency: "MNT", netMinor: 300_000 });
    await t.makeDocument({ organizationId: partner.id, currency: "MNT", netMinor: 50_000 });
    await t.makeDocument({ organizationId: null, buyerUserId: person.id, currency: "MNT", netMinor: 20_000 });

    const report = await q.getRequirementProfitReport(finance, {});
    expect(report.rows.find((r) => r.requirementId === null && r.currency === "MNT")).toMatchObject({ revenueMinor: uncountedBefore + 300_000 });
    expect(report.rows.find((r) => r.requirementId === req.id && r.currency === "MNT")).toMatchObject({ revenueMinor: 800_000 });
    expect(report.totals.find((r) => r.currency === "MNT")).toMatchObject({ revenueMinor: totalBefore + 1_100_000 });
    expect(report.truncated).toBe(false);
    expect(report.totals).toEqual(totalsByCurrency(report.rows));
  });

  it("puts public-form requirements under the employer of their invoices, or under no employer account", async () => {
    const employer = await t.makeOrganization("employer", "Public Form Buyer");
    const noEmployerBefore = (await q.getEmployerProfitReport(finance, {})).rows.find((r) => r.organizationId === null && r.currency === "ZMW");
    const withInvoice = await t.makeRequirement({ organizationId: null });
    const withoutInvoice = await t.makeRequirement({ organizationId: null });
    await addCost(withInvoice.id, "BWP", 10_000, "2026-11-01");
    await addCost(withoutInvoice.id, "ZMW", 7_000, "2026-11-01");
    const invoice = await t.makeDocument({ organizationId: employer.id, currency: "BWP", netMinor: 40_000 });
    await link(withInvoice.id, invoice.id);

    const report = await q.getEmployerProfitReport(finance, {});
    expect(report.truncated).toBe(false);
    expect(report.rows.find((r) => r.organizationId === employer.id && r.currency === "BWP")).toMatchObject({
      employerName: employer.name,
      revenueMinor: 40_000,
      costsMinor: 10_000,
      profitMinor: 30_000,
      marginBasisPoints: 7_500,
      requirementsWithCosts: 1,
    });
    expect(report.rows.find((r) => r.organizationId === null && r.currency === "ZMW")).toMatchObject({
      costsMinor: (noEmployerBefore?.costsMinor ?? 0) + 7_000,
      requirementsWithCosts: (noEmployerBefore?.requirementsWithCosts ?? 0) + 1,
    });
    expect(report.rows.at(-1)!.organizationId).toBeNull();
    expect(report.totals).toEqual(totalsByCurrency(report.rows));

    const byRequirement = await q.getRequirementProfitReport(finance, {});
    expect(byRequirement.totals).toEqual(report.totals);
    expect(byRequirement.rows.find((r) => r.requirementId === withInvoice.id)).toMatchObject({ organizationId: employer.id, employerName: employer.name });

    const drilled = await q.getRequirementProfitReport(finance, { org: employer.id });
    expect(drilled.rows.map((r) => r.requirementId)).toEqual([withInvoice.id]);
    expect(drilled.totals).toEqual(totalsByCurrency(drilled.rows));
    const oneEmployer = await q.getEmployerProfitReport(finance, { org: employer.id });
    expect(oneEmployer.rows.map((r) => r.currency)).toEqual(["BWP"]);
    expect(oneEmployer.totals).toEqual(drilled.totals);
  });

  it("lists cost lines with filters, pages and per-currency totals", async () => {
    const org = await t.makeOrganization("employer", "Lines Employer");
    const req = await t.makeRequirement({ organizationId: org.id, title: "Pipe fitters for Qatar" });
    const receipt = await fx.createFileRow({ purpose: "cost_receipt", ownerUserId: finance.user.id });
    await addCost(req.id, "INR", 100_000, "2026-10-01", { category: "travel", paidTo: "IndiGo" });
    await addCost(req.id, "INR", 200_000, "2026-10-15", { category: "medical", paidTo: "Apollo Clinic", receiptFileId: receipt });
    await addCost(req.id, "AED", 30_000, "2026-11-01", { category: "travel", paidTo: "Emirates 100%_off" });
    await addCost(req.id, "INR", 999, "2026-11-02", { deletedAt: new Date() });

    const page = { page: 1, pageSize: 2, offset: 0 };
    const all = await q.listCostLines(finance, { org: org.id }, page);
    expect(all.total).toBe(3);
    expect(all.pageCount).toBe(2);
    expect(all.items.map((c) => c.paidTo)).toEqual(["Emirates 100%_off", "Apollo Clinic"]);
    expect(all.items[1]).toMatchObject({ requirementCode: req.code, requirementTitle: req.title, employerName: org.name, createdByName: "Finance Reader", receipt: expect.objectContaining({ id: receipt }) });
    expect(all.totals).toEqual([
      { currency: "AED", amountMinor: 30_000 },
      { currency: "INR", amountMinor: 300_000 },
    ]);

    expect((await q.listCostLines(finance, { org: org.id, category: "travel" }, page)).total).toBe(2);
    expect((await q.listCostLines(finance, { org: org.id, from: "2026-10-10", to: "2026-10-31" }, page)).items.map((c) => c.paidTo)).toEqual(["Apollo Clinic"]);
    expect((await q.listCostLines(finance, { q: "apollo", org: org.id }, page)).total).toBe(1);
    expect((await q.listCostLines(finance, { q: req.code.toLowerCase() }, page)).total).toBe(3);
    // LIKE wildcards in the search are literal.
    expect((await q.listCostLines(finance, { q: "100%_", org: org.id }, page)).items.map((c) => c.paidTo)).toEqual(["Emirates 100%_off"]);
    expect((await q.listCostLines(finance, { q: "%", org: org.id }, page)).items.map((c) => c.paidTo)).toEqual(["Emirates 100%_off"]);

    const exported = await q.listCostLinesForExport(finance, { org: org.id }, 2);
    expect(exported).toMatchObject({ truncated: true });
    expect(exported.items).toHaveLength(2);
    await expect(q.listCostLines(fx.staffContext(finance.user, ["commercial.payments"]), {}, page)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("offers non-draft requirements and preselects the last cost currency", async () => {
    const org = await t.makeOrganization("employer", "Options Employer");
    const live = await t.makeRequirement({ organizationId: org.id });
    const draft = await t.makeRequirement({ organizationId: org.id, status: "draft" });
    const options = await q.listCostRequirementOptions(finance);
    expect(options.find((o) => o.value === live.id)?.label).toBe(`${live.code} · ${live.title} · ${org.name}`);
    expect(options.some((o) => o.value === draft.id)).toBe(false);

    expect(await q.defaultCostCurrency(live.id)).toBe("INR");
    await addCost(live.id, "KWD", 1_000, "2026-11-01");
    expect(await q.defaultCostCurrency(live.id)).toBe("KWD");
  });
});
