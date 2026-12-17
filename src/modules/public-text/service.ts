import "server-only";

import { and, eq, isNotNull } from "drizzle-orm";

import type { PlatformPermission } from "@/config/permissions";
import { db, type DbOrTx } from "@/db";
import { publicTextHistory, publicTextOverrides, type PublicTextAction, type PublicTextOverrideRow } from "@/db/schema/public-text";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { codeTextShown, hasKey } from "./catalogue";
import { placeholderProblem, type TextRef } from "./schemas";
import { findScope, isLockedKey, type EditableScope } from "./scopes";

/**
 * Website text writes (/admin/content/text). Save a draft needs content.edit; publish, revert and discard need
 * content.publish. Rows are locked while changing, every change adds a history row (text only) and an audit entry
 * (scope, key and language only). Each write returns the public paths to revalidate.
 */

export type TextWrite = { paths: readonly string[] };

const NOT_EDITABLE = "This text cannot be edited here.";

function assertCan(ctx: StaffContext, permission: PlatformPermission): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

function entryFor(ref: TextRef): EditableScope {
  const entry = findScope(ref.scope);
  if (!entry || !hasKey(entry, ref.key)) throw new ActionError(NOT_EDITABLE, { code: "not_found" });
  return entry;
}

/** The value rules that need the code text: same placeholders; the no-fee promise is never blank (blank is refused for every key). */
function checkValue(entry: EditableScope, ref: TextRef, value: string): void {
  const problem = placeholderProblem(codeTextShown(entry, ref.key, ref.locale), value);
  if (problem) throw new ActionError(problem, { fieldErrors: { value: [problem] } });
  if (isLockedKey(ref.scope, ref.key) && !value.trim()) {
    const message = "This line carries the promise that workers never pay a fee. It cannot be blank.";
    throw new ActionError(message, { fieldErrors: { value: [message] } });
  }
}

/** The row of a text, created empty when missing, locked for this transaction. */
async function lockRow(tx: DbOrTx, ref: TextRef, create: boolean): Promise<PublicTextOverrideRow | null> {
  if (create) await tx.insert(publicTextOverrides).values({ scope: ref.scope, key: ref.key, locale: ref.locale }).onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(publicTextOverrides)
    .where(and(eq(publicTextOverrides.scope, ref.scope), eq(publicTextOverrides.key, ref.key), eq(publicTextOverrides.locale, ref.locale)))
    .for("update");
  return row ?? null;
}

async function record(
  tx: DbOrTx,
  ctx: StaffContext,
  row: PublicTextOverrideRow,
  action: PublicTextAction,
  value: string | null,
): Promise<void> {
  await tx.insert(publicTextHistory).values({ overrideId: row.id, action, value, previousValue: row.value, actorUserId: ctx.user.id });
  await audit({
    action: `public_text.${action}`,
    entityType: "public_text",
    entityId: row.id,
    actorUserId: ctx.user.id,
    metadata: { scope: row.scope, key: row.key, locale: row.locale },
    tx,
  });
}

/** Saves a draft (shown only in staff preview until published). */
export async function saveDraft(ctx: StaffContext, ref: TextRef, value: string): Promise<TextWrite> {
  assertCan(ctx, "content.edit");
  const entry = entryFor(ref);
  checkValue(entry, ref, value);
  await db.transaction(async (tx) => {
    const row = (await lockRow(tx, ref, true))!;
    await tx
      .update(publicTextOverrides)
      .set({ draftValue: value, draftUpdatedAt: new Date(), draftByUserId: ctx.user.id })
      .where(eq(publicTextOverrides.id, row.id));
    await record(tx, ctx, row, "draft_saved", value);
  });
  return { paths: [] };
}

/** Puts a text live: the given value, or the saved draft when no value is given. The draft is cleared. */
export async function publishText(ctx: StaffContext, ref: TextRef, value?: string): Promise<TextWrite> {
  assertCan(ctx, "content.publish");
  const entry = entryFor(ref);
  if (value !== undefined) checkValue(entry, ref, value);
  await db.transaction(async (tx) => {
    const row = await lockRow(tx, ref, value !== undefined);
    const text = value ?? row?.draftValue ?? null;
    if (!row || text === null) throw new ActionError("There is no draft to publish.", { code: "no_draft" });
    if (value === undefined) checkValue(entry, ref, text);
    await tx
      .update(publicTextOverrides)
      .set({ value: text, draftValue: null, draftUpdatedAt: null, draftByUserId: null, publishedAt: new Date(), publishedByUserId: ctx.user.id })
      .where(eq(publicTextOverrides.id, row.id));
    await record(tx, ctx, row, "published", text);
  });
  return { paths: entry.paths };
}

/** Publishes every saved draft of a page. Drafts that no longer fit the code text (placeholders) are refused as a whole. */
export async function publishScopeDrafts(ctx: StaffContext, scope: string): Promise<TextWrite & { count: number }> {
  assertCan(ctx, "content.publish");
  const entry = findScope(scope);
  if (!entry) throw new ActionError(NOT_EDITABLE, { code: "not_found" });
  const count = await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(publicTextOverrides)
      .where(and(eq(publicTextOverrides.scope, scope), isNotNull(publicTextOverrides.draftValue)))
      .for("update");
    const now = new Date();
    let published = 0;
    for (const row of rows) {
      const ref: TextRef = { scope, key: row.key, locale: row.locale };
      if (!hasKey(entry, row.key)) continue;
      const problem = placeholderProblem(codeTextShown(entry, row.key, row.locale), row.draftValue!);
      if (problem) throw new ActionError(`The draft of ${ref.key} (${ref.locale}): ${problem} Fix it, then publish again.`);
      await tx
        .update(publicTextOverrides)
        .set({ value: row.draftValue, draftValue: null, draftUpdatedAt: null, draftByUserId: null, publishedAt: now, publishedByUserId: ctx.user.id })
        .where(eq(publicTextOverrides.id, row.id));
      await record(tx, ctx, row, "published", row.draftValue);
      published += 1;
    }
    return published;
  });
  if (!count) throw new ActionError("There are no drafts to publish on this page.", { code: "no_draft" });
  return { paths: entry.paths, count };
}

/** Back to the code text: the live override and any draft are removed (the history keeps them). */
export async function revertText(ctx: StaffContext, ref: TextRef): Promise<TextWrite> {
  assertCan(ctx, "content.publish");
  const entry = entryFor(ref);
  await db.transaction(async (tx) => {
    const row = await lockRow(tx, ref, false);
    if (!row || (row.value === null && row.draftValue === null)) throw new ActionError("This text already shows the original.", { code: "nothing_to_revert" });
    await tx
      .update(publicTextOverrides)
      .set({ value: null, draftValue: null, draftUpdatedAt: null, draftByUserId: null, publishedAt: new Date(), publishedByUserId: ctx.user.id })
      .where(eq(publicTextOverrides.id, row.id));
    await record(tx, ctx, row, "reverted", null);
  });
  return { paths: entry.paths };
}

/** Drops the saved draft; the live text stays. The history row keeps the dropped draft as its value. */
export async function discardDraft(ctx: StaffContext, ref: TextRef): Promise<TextWrite> {
  assertCan(ctx, "content.publish");
  entryFor(ref);
  await db.transaction(async (tx) => {
    const row = await lockRow(tx, ref, false);
    if (!row || row.draftValue === null) throw new ActionError("There is no draft to discard.", { code: "no_draft" });
    await tx.update(publicTextOverrides).set({ draftValue: null, draftUpdatedAt: null, draftByUserId: null }).where(eq(publicTextOverrides.id, row.id));
    await record(tx, ctx, row, "draft_discarded", row.draftValue);
  });
  return { paths: [] };
}
