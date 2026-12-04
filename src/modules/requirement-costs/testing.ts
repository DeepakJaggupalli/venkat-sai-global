/**
 * Integration-test fixtures for costs and profit per requirement (never imported by app code). Builds organisations,
 * requirements and issued documents directly, so tests do not depend on the invoicing flow (tested in commercial).
 */
import { randomUUID } from "node:crypto";

import { db } from "@/db";
import { invoices, organizations, requirementRequests } from "@/db/schema";
import type { InvoiceDocumentType, InvoiceStatus } from "@/db/schema/commercial";
import type { OrgType } from "@/db/schema/_constants";
import type { RequirementStatus } from "@/db/schema/operations";

const run = randomUUID().slice(0, 6).toUpperCase();
let counter = 0;
const next = () => (counter += 1);

export async function makeOrganization(type: OrgType = "employer", name = `Costs Test Org ${run}`) {
  const n = next();
  const [org] = await db
    .insert(organizations)
    .values({ type, employerKind: type === "employer" ? "direct_company" : null, name: `${name} ${n}`, slug: `costs-${run.toLowerCase()}-${n}`, status: "verified", countryCode: "IN" })
    .returning();
  return org!;
}

export async function makeRequirement(opts: { organizationId?: string | null; status?: RequirementStatus; title?: string; createdAt?: Date } = {}) {
  const n = next();
  const [row] = await db
    .insert(requirementRequests)
    .values({
      code: `VSG-REQ-T${run}${n}`,
      organizationId: opts.organizationId ?? null,
      organizationName: opts.organizationId ? null : `Public Form Company ${n}`,
      source: opts.organizationId ? "employer_portal" : "public_form",
      title: opts.title ?? `Welders ${run} ${n}`,
      contactName: "Test Contact",
      totalPositions: 5,
      status: opts.status ?? "sourcing",
      submittedAt: opts.status === "draft" ? null : new Date(),
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    })
    .returning();
  return row!;
}

const SNAPSHOT = { legalName: "Test Party" };

/** An issued (or other-status) invoice or credit note; `netMinor` is the subtotal, tax is added on top. */
export async function makeDocument(opts: {
  organizationId: string | null;
  buyerUserId?: string | null;
  currency: string;
  netMinor: number;
  discountMinor?: number;
  taxMinor?: number;
  status?: InvoiceStatus;
  documentType?: InvoiceDocumentType;
  originalInvoiceId?: string;
  issuedAt?: Date;
  amountPaidMinor?: number;
}) {
  const n = next();
  const status = opts.status ?? "issued";
  const discountMinor = opts.discountMinor ?? 0;
  const taxMinor = opts.taxMinor ?? 0;
  const [row] = await db
    .insert(invoices)
    .values({
      currency: opts.currency,
      code: status === "draft" ? null : `T${run}${String(n).padStart(4, "0")}`,
      documentType: opts.documentType ?? "invoice",
      originalInvoiceId: opts.originalInvoiceId ?? null,
      organizationId: opts.organizationId,
      buyerUserId: opts.buyerUserId ?? null,
      status,
      subtotalMinor: opts.netMinor,
      discountMinor,
      taxMinor,
      totalMinor: opts.netMinor - discountMinor + taxMinor,
      amountPaidMinor: opts.amountPaidMinor ?? 0,
      issuedAt: status === "draft" ? null : (opts.issuedAt ?? new Date()),
      voidedAt: status === "void" ? new Date() : null,
      buyerSnapshot: status === "draft" ? null : SNAPSHOT,
      sellerSnapshot: status === "draft" ? null : SNAPSHOT,
    })
    .returning();
  return row!;
}
