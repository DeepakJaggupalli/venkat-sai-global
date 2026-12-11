import "server-only";

import { and, asc, eq, isNotNull, isNull, type SQL } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { users, whatsappTemplates } from "@/db/schema";
import type { WhatsappBuiltInTemplate, WhatsappLanguage, WhatsappTemplatePurpose } from "@/db/schema/whatsapp-messages";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { standardBody } from "./i18n";
import { BUILT_IN_KEYS, BUILT_IN_META, LANGUAGE_VALUES, LIBRARY_PERMISSIONS, parseTemplateRef, TEMPLATE_EDIT_PERMISSION, type TemplateRef } from "./rules";
import type { OwnTemplateInput, StandardTemplateInput, TemplateActiveInput } from "./schemas";

/**
 * The template library: six standard templates in code (worker-whatsapp catalogue) merged with whatsapp_templates
 * rows (the office's wording of a standard one, or the office's own templates). Reading needs candidates.manage or
 * notifications.templates; every change needs notifications.templates and is audited (no texts in the audit).
 */

export type TemplateBodies = Record<WhatsappLanguage, string | null>;

export type ResolvedTemplate = {
  ref: TemplateRef;
  title: string;
  purpose: WhatsappTemplatePurpose;
  standard: boolean;
  builtInKey: WhatsappBuiltInTemplate | null;
  /** Our own template's id (null for standard ones). */
  templateId: string | null;
  /** Standard templates: the languages the office reworded. */
  reworded: WhatsappLanguage[];
  isActive: boolean;
  /** The text in each language; null = not offered in that language. */
  bodies: TemplateBodies;
  /** Standard templates: the wording in code (for "Use standard wording"); null for our own. */
  standardBodies: TemplateBodies | null;
  updatedAt: Date | null;
  updatedByName: string | null;
};

type Row = typeof whatsappTemplates.$inferSelect & { updatedByName: string | null };

function rowBodies(row: Pick<Row, "bodyEn" | "bodyHi" | "bodyTe"> | null): TemplateBodies {
  return { en: row?.bodyEn ?? null, hi: row?.bodyHi ?? null, te: row?.bodyTe ?? null };
}

function languagesWithText(bodies: TemplateBodies): WhatsappLanguage[] {
  return LANGUAGE_VALUES.filter((l) => Boolean(bodies[l]));
}

function standardTemplate(key: WhatsappBuiltInTemplate, row: Row | null): ResolvedTemplate {
  const own = rowBodies(row);
  const code = Object.fromEntries(LANGUAGE_VALUES.map((l) => [l, standardBody(key, l) || null])) as TemplateBodies;
  const bodies = Object.fromEntries(LANGUAGE_VALUES.map((l) => [l, own[l] ?? code[l]])) as TemplateBodies;
  return {
    ref: key,
    title: BUILT_IN_META[key].title,
    purpose: BUILT_IN_META[key].purpose,
    standard: true,
    builtInKey: key,
    templateId: null,
    reworded: languagesWithText(own),
    isActive: row?.isActive ?? true,
    bodies,
    standardBodies: code,
    updatedAt: row?.updatedAt ?? null,
    updatedByName: row?.updatedByName ?? null,
  };
}

function ownTemplate(row: Row): ResolvedTemplate {
  return {
    ref: `own:${row.id}`,
    title: row.title ?? "Untitled",
    purpose: row.purpose ?? "update",
    standard: false,
    builtInKey: null,
    templateId: row.id,
    reworded: [],
    isActive: row.isActive,
    bodies: rowBodies(row),
    standardBodies: null,
    updatedAt: row.updatedAt,
    updatedByName: row.updatedByName,
  };
}

async function loadRows(where: SQL | undefined, tx: DbOrTx = db): Promise<Row[]> {
  const rows = await tx
    .select({ t: whatsappTemplates, updatedByName: users.displayName })
    .from(whatsappTemplates)
    .leftJoin(users, eq(users.id, whatsappTemplates.updatedByUserId))
    .where(where)
    .orderBy(asc(whatsappTemplates.title), asc(whatsappTemplates.createdAt));
  return rows.map((r) => ({ ...r.t, updatedByName: r.updatedByName }));
}

export function canViewTemplates(ctx: StaffContext): boolean {
  return staffCan(ctx, [...LIBRARY_PERMISSIONS], "any");
}

export function canEditTemplates(ctx: StaffContext): boolean {
  return staffCan(ctx, TEMPLATE_EDIT_PERMISSION);
}

function assertView(ctx: StaffContext): void {
  if (!canViewTemplates(ctx)) throw new ActionError("You do not have permission to see WhatsApp templates.", { code: "forbidden" });
}

function assertEdit(ctx: StaffContext): void {
  if (!canEditTemplates(ctx)) throw new ActionError("Changing WhatsApp templates needs the permission to manage notification templates.", { code: "forbidden" });
}

/** Standard templates first (in code order), then ours by title. `activeOnly` = what the template picker offers. */
export async function listTemplates(ctx: StaffContext, opts: { activeOnly: boolean }): Promise<ResolvedTemplate[]> {
  assertView(ctx);
  const rows = await loadRows(undefined);
  const byKey = new Map(rows.flatMap((r) => (r.builtInKey ? [[r.builtInKey, r] as const] : [])));
  const all = [...BUILT_IN_KEYS.map((key) => standardTemplate(key, byKey.get(key) ?? null)), ...rows.filter((r) => !r.builtInKey).map(ownTemplate)];
  return opts.activeOnly ? all.filter((t) => t.isActive) : all;
}

/** One template by ref (a standard key or own:<id>), or null when there is no such template. */
export async function resolveTemplate(ref: string, tx: DbOrTx = db): Promise<ResolvedTemplate | null> {
  const parsed = parseTemplateRef(ref);
  if (!parsed) return null;
  if ("builtInKey" in parsed) {
    const [row] = await loadRows(eq(whatsappTemplates.builtInKey, parsed.builtInKey), tx);
    return standardTemplate(parsed.builtInKey, row ?? null);
  }
  const [row] = await loadRows(and(eq(whatsappTemplates.id, parsed.templateId), isNull(whatsappTemplates.builtInKey)), tx);
  return row ? ownTemplate(row) : null;
}

/** Create or change one of our own templates. */
export async function saveOwnTemplate(ctx: StaffContext, input: OwnTemplateInput): Promise<{ ref: TemplateRef }> {
  assertEdit(ctx);
  const values = { title: input.title, purpose: input.purpose, bodyEn: input.bodyEn, bodyHi: input.bodyHi, bodyTe: input.bodyTe, updatedByUserId: ctx.user.id };
  return db.transaction(async (tx) => {
    let id: string;
    if (input.id) {
      const [row] = await tx
        .update(whatsappTemplates)
        .set(values)
        .where(and(eq(whatsappTemplates.id, input.id), isNull(whatsappTemplates.builtInKey)))
        .returning({ id: whatsappTemplates.id });
      if (!row) throw new ActionError("This template could not be found.", { code: "not_found" });
      id = row.id;
    } else {
      const [row] = await tx.insert(whatsappTemplates).values(values).returning({ id: whatsappTemplates.id });
      id = row!.id;
    }
    const ref: TemplateRef = `own:${id}`;
    await audit({ action: "whatsapp_template.saved", entityType: "whatsapp_template", entityId: id, actorUserId: ctx.user.id, metadata: { ref, languages: languagesWithText(rowBodies(input)) }, tx });
    return { ref };
  });
}

/** The office row of a standard template, created on first use (the partial unique index keeps one per key). */
async function ensureStandardRow(key: WhatsappBuiltInTemplate, userId: string, tx: DbOrTx): Promise<void> {
  await tx.insert(whatsappTemplates).values({ builtInKey: key, updatedByUserId: userId }).onConflictDoNothing();
}

/** The office's wording of a standard template; a blank language goes back to the standard wording. */
export async function saveStandardTemplate(ctx: StaffContext, input: StandardTemplateInput): Promise<{ ref: TemplateRef }> {
  assertEdit(ctx);
  return db.transaction(async (tx) => {
    await ensureStandardRow(input.key, ctx.user.id, tx);
    const [row] = await tx
      .update(whatsappTemplates)
      .set({ bodyEn: input.bodyEn, bodyHi: input.bodyHi, bodyTe: input.bodyTe, updatedByUserId: ctx.user.id })
      .where(eq(whatsappTemplates.builtInKey, input.key))
      .returning({ id: whatsappTemplates.id });
    await audit({
      action: "whatsapp_template.saved",
      entityType: "whatsapp_template",
      entityId: row!.id,
      actorUserId: ctx.user.id,
      metadata: { ref: input.key, languages: languagesWithText(rowBodies(input)) },
      tx,
    });
    return { ref: input.key };
  });
}

/** Archive (hide from the picker) or restore a template. Batches already made keep their copy of the text. */
export async function setTemplateActive(ctx: StaffContext, input: TemplateActiveInput): Promise<{ ref: TemplateRef }> {
  assertEdit(ctx);
  const parsed = parseTemplateRef(input.ref);
  if (!parsed) throw new ActionError("This template could not be found.", { code: "not_found" });
  return db.transaction(async (tx) => {
    if ("builtInKey" in parsed) await ensureStandardRow(parsed.builtInKey, ctx.user.id, tx);
    const [row] = await tx
      .update(whatsappTemplates)
      .set({ isActive: input.active, updatedByUserId: ctx.user.id })
      .where("builtInKey" in parsed ? eq(whatsappTemplates.builtInKey, parsed.builtInKey) : and(eq(whatsappTemplates.id, parsed.templateId), isNotNull(whatsappTemplates.title)))
      .returning({ id: whatsappTemplates.id });
    const id = row?.id;
    if (!id) throw new ActionError("This template could not be found.", { code: "not_found" });
    await audit({
      action: input.active ? "whatsapp_template.restored" : "whatsapp_template.archived",
      entityType: "whatsapp_template",
      entityId: id,
      actorUserId: ctx.user.id,
      metadata: { ref: input.ref },
      tx,
    });
    return { ref: input.ref };
  });
}
