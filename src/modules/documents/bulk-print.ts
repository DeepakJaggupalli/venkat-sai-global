import "server-only";

import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";

import { db } from "@/db";
import { issuedDocuments } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import type { IssuedDocumentKind } from "./content";
import { documentRenderExtras, renderDocument, renderIdCard } from "./service";

/**
 * Bulk printing (Certificates and letters): every approved document matching the list filters in one PDF, and the
 * trade test wallet cards 10 per A4 sheet with cut marks. Approved documents only (drafts are never printed in bulk).
 */

export const BULK_PRINT_MAX = 100;
export type BulkPrintFilters = { kind?: IssuedDocumentKind; q?: string };
export type BulkPrintResult = { bytes: Uint8Array; count: number; capped: boolean };

async function approvedRows(ctx: StaffContext, filters: BulkPrintFilters) {
  if (!staffCan(ctx, "training.certificates")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const q = filters.q?.trim().slice(0, 100);
  const rows = await db
    .select()
    .from(issuedDocuments)
    .where(
      and(
        eq(issuedDocuments.status, "approved"),
        filters.kind ? eq(issuedDocuments.kind, filters.kind) : undefined,
        q ? or(ilike(issuedDocuments.holderName, `%${q}%`), ilike(issuedDocuments.code, `%${q}%`), sql`${issuedDocuments.content}->>'programme' ilike ${`%${q}%`}`) : undefined,
      ),
    )
    // Grouped by course or job, then by name: easy to hand out.
    .orderBy(sql`${issuedDocuments.content}->>'programme'`, asc(issuedDocuments.holderName))
    .limit(BULK_PRINT_MAX + 1);
  return { rows: rows.slice(0, BULK_PRINT_MAX), capped: rows.length > BULK_PRINT_MAX };
}

/** Every approved certificate and letter matching the filters, one after another in a single PDF. */
export async function renderDocumentsForPrint(ctx: StaffContext, filters: BulkPrintFilters): Promise<BulkPrintResult | null> {
  const { rows, capped } = await approvedRows(ctx, filters);
  if (!rows.length) return null;
  const extras = await documentRenderExtras();
  const out = await PDFDocument.create();
  out.setTitle("Certificates and letters");
  for (const row of rows) {
    const { bytes } = await renderDocument(row, new Date(), extras);
    const src = await PDFDocument.load(bytes);
    for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
  }
  await audit({ action: "document.bulk_printed", entityType: "issued_document", entityId: null, actorUserId: ctx.user.id, metadata: { count: rows.length, kind: filters.kind ?? null, q: filters.q ?? null } });
  return { bytes: await out.save(), count: rows.length, capped };
}

const A4_W = 595.28;
const A4_H = 841.89;
const CARD_W = 242.65;
const CARD_H = 153.07;
const COLS = 2;
const ROWS = 5;

function cutMarks(page: PDFPage, left: number, bottom: number): void {
  const grey = rgb(0.55, 0.55, 0.55);
  const len = 14;
  const gap = 4;
  const top = bottom + ROWS * CARD_H;
  const right = left + COLS * CARD_W;
  for (let c = 0; c <= COLS; c++) {
    const x = left + c * CARD_W;
    page.drawLine({ start: { x, y: top + gap }, end: { x, y: top + gap + len }, thickness: 0.5, color: grey });
    page.drawLine({ start: { x, y: bottom - gap }, end: { x, y: bottom - gap - len }, thickness: 0.5, color: grey });
  }
  for (let r = 0; r <= ROWS; r++) {
    const y = bottom + r * CARD_H;
    page.drawLine({ start: { x: left - gap, y }, end: { x: left - gap - len, y }, thickness: 0.5, color: grey });
    page.drawLine({ start: { x: right + gap, y }, end: { x: right + gap + len, y }, thickness: 0.5, color: grey });
  }
}

/** Approved trade test wallet cards, 10 per A4 sheet (2 x 5, credit-card size) with cut marks. */
export async function renderIdCardSheets(ctx: StaffContext, filters: Omit<BulkPrintFilters, "kind">): Promise<BulkPrintResult | null> {
  const { rows, capped } = await approvedRows(ctx, { ...filters, kind: "trade_test_certificate" });
  if (!rows.length) return null;
  const out = await PDFDocument.create();
  out.setTitle("Trade test cards");
  const left = (A4_W - COLS * CARD_W) / 2;
  const bottom = (A4_H - ROWS * CARD_H) / 2;
  let page: PDFPage | null = null;
  for (const [i, row] of rows.entries()) {
    const card = await renderIdCard(row);
    if (!card) continue;
    const slot = i % (COLS * ROWS);
    if (slot === 0 || !page) {
      page = out.addPage([A4_W, A4_H]);
      cutMarks(page, left, bottom);
    }
    const [embedded] = await out.embedPdf(card.bytes, [0]);
    const x = left + (slot % COLS) * CARD_W;
    const y = bottom + (ROWS - 1 - Math.floor(slot / COLS)) * CARD_H;
    page.drawPage(embedded, { x, y, width: CARD_W, height: CARD_H });
    page.drawRectangle({ x, y, width: CARD_W, height: CARD_H, borderColor: rgb(0.85, 0.85, 0.85), borderWidth: 0.25 });
  }
  await audit({ action: "document.cards_printed", entityType: "issued_document", entityId: null, actorUserId: ctx.user.id, metadata: { count: rows.length, q: filters.q ?? null } });
  return { bytes: await out.save(), count: rows.length, capped };
}
