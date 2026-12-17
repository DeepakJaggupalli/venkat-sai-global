import "server-only";

import { and, asc, eq, max } from "drizzle-orm";

import { db } from "@/db";
import { formCustomFields } from "@/db/schema";
import { CUSTOM_FIELD_KEY_RE, type CustomFieldForm, type CustomFieldKind, type CustomFieldOption, type FormCustomFieldRow } from "@/db/schema/form-custom-fields";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

import { countActiveFields, getField } from "./queries";
import { CUSTOM_OPTION_VALUE_RE, TRANSLATED_FORMS, type CreateFieldInput, type FieldOptionInput, type MoveFieldInput, type UpdateFieldInput } from "./schemas";

/**
 * Staff-defined extra questions on the public CV, requirement and call-back forms (settings.manage). A question's key
 * (made from its English wording) and kind never change once created, because answers are stored by key. Questions
 * are archived instead of deleted, so earlier answers keep their wording. At most custom_fields.max_per_form active
 * questions per form. Every change is audited (form_field.*).
 */

function assertManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "settings.manage")) throw new ActionError("You do not have permission to change form questions.", { code: "forbidden" });
}

/** lower_snake_case from English text, starting with a letter (keys and option values). */
function slugOf(text: string, maxLength: number): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLength)
    .replace(/_+$/, "");
}

function uniqueOf(base: string, taken: ReadonlySet<string>, maxLength: number): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, maxLength - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function keyFromLabel(label: string, taken: ReadonlySet<string>): string {
  let base = slugOf(label, 36);
  if (!/^[a-z]/.test(base)) base = `q_${base}`.replace(/_+$/, "");
  if (!CUSTOM_FIELD_KEY_RE.test(base)) base = "question";
  return uniqueOf(base, taken, 40);
}

/** Options as stored: existing values kept, new ones made from the English label; empty translations dropped. */
function storedOptions(kind: CustomFieldKind, options: readonly FieldOptionInput[]): CustomFieldOption[] {
  if (kind !== "choice") return [];
  const taken = new Set<string>();
  return options.map((option) => {
    const kept = option.value && CUSTOM_OPTION_VALUE_RE.test(option.value) && !taken.has(option.value) ? option.value : null;
    const value = kept ?? uniqueOf(slugOf(option.label, 36) || "option", taken, 40);
    taken.add(value);
    return { value, label: option.label, ...(option.labelHi ? { labelHi: option.labelHi } : {}), ...(option.labelTe ? { labelTe: option.labelTe } : {}) };
  });
}

/** Hindi and Telugu wording only on the forms shown in those languages. */
function wordingOf(form: CustomFieldForm, input: CreateFieldInput | UpdateFieldInput) {
  const translated = TRANSLATED_FORMS.includes(form);
  return {
    label: input.label,
    labelHi: translated ? (input.labelHi ?? null) : null,
    labelTe: translated ? (input.labelTe ?? null) : null,
    help: input.help ?? null,
    helpHi: translated ? (input.helpHi ?? null) : null,
    helpTe: translated ? (input.helpTe ?? null) : null,
    required: input.required,
    showInExport: input.showInExport,
  };
}

async function assertRoom(form: CustomFieldForm): Promise<void> {
  const [limit, active] = await Promise.all([getSetting("custom_fields.max_per_form"), countActiveFields(form)]);
  if (active >= limit) {
    throw new ActionError(`This form already has ${active} questions (the most allowed is ${limit}). Archive one first, or raise the limit on this page.`, { code: "limit" });
  }
}

async function loadField(id: string): Promise<FormCustomFieldRow> {
  const field = await getField(id);
  if (!field) throw new ActionError("This question no longer exists.", { code: "not_found" });
  return field;
}

export async function createField(ctx: StaffContext, input: CreateFieldInput): Promise<{ id: string }> {
  assertManage(ctx);
  await assertRoom(input.form);
  const existing = await db.select({ key: formCustomFields.key, sortOrder: formCustomFields.sortOrder }).from(formCustomFields).where(eq(formCustomFields.form, input.form));
  const key = keyFromLabel(input.label, new Set(existing.map((r) => r.key)));
  const sortOrder = existing.reduce((top, r) => Math.max(top, r.sortOrder), 0) + 1;
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(formCustomFields)
      .values({
        form: input.form,
        key,
        kind: input.kind,
        ...wordingOf(input.form, input),
        options: storedOptions(input.kind, input.options),
        sortOrder,
        createdByUserId: ctx.user.id,
        updatedByUserId: ctx.user.id,
      })
      .returning({ id: formCustomFields.id });
    await audit({ action: "form_field.created", entityType: "form_custom_field", entityId: row!.id, metadata: { form: input.form, key, kind: input.kind, required: input.required }, tx });
    return row!.id;
  });
  return { id };
}

export async function updateField(ctx: StaffContext, input: UpdateFieldInput): Promise<FormCustomFieldRow> {
  assertManage(ctx);
  const field = await loadField(input.id);
  if (field.kind === "choice" && input.options.length === 0) throw new ActionError("Add at least one option.", { fieldErrors: { options: ["Add at least one option"] } });
  await db.transaction(async (tx) => {
    await tx
      .update(formCustomFields)
      .set({ ...wordingOf(field.form, input), options: storedOptions(field.kind, input.options), updatedByUserId: ctx.user.id })
      .where(eq(formCustomFields.id, field.id));
    await audit({ action: "form_field.updated", entityType: "form_custom_field", entityId: field.id, metadata: { form: field.form, key: field.key, required: input.required, showInExport: input.showInExport }, tx });
  });
  return field;
}

export async function archiveField(ctx: StaffContext, id: string): Promise<FormCustomFieldRow> {
  assertManage(ctx);
  const field = await loadField(id);
  if (!field.active) return field;
  await db.transaction(async (tx) => {
    await tx.update(formCustomFields).set({ active: false, updatedByUserId: ctx.user.id }).where(eq(formCustomFields.id, field.id));
    await audit({ action: "form_field.archived", entityType: "form_custom_field", entityId: field.id, metadata: { form: field.form, key: field.key }, tx });
  });
  return field;
}

export async function restoreField(ctx: StaffContext, id: string): Promise<FormCustomFieldRow> {
  assertManage(ctx);
  const field = await loadField(id);
  if (field.active) return field;
  await assertRoom(field.form);
  const [top] = await db.select({ value: max(formCustomFields.sortOrder) }).from(formCustomFields).where(and(eq(formCustomFields.form, field.form), eq(formCustomFields.active, true)));
  await db.transaction(async (tx) => {
    await tx
      .update(formCustomFields)
      .set({ active: true, sortOrder: (top?.value ?? 0) + 1, updatedByUserId: ctx.user.id })
      .where(eq(formCustomFields.id, field.id));
    await audit({ action: "form_field.restored", entityType: "form_custom_field", entityId: field.id, metadata: { form: field.form, key: field.key }, tx });
  });
  return field;
}

/** Moves an active question one place up or down; the form's questions are renumbered 1..n. */
export async function moveField(ctx: StaffContext, input: MoveFieldInput): Promise<FormCustomFieldRow> {
  assertManage(ctx);
  const field = await loadField(input.id);
  if (!field.active) throw new ActionError("Restore this question before moving it.");
  await db.transaction(async (tx) => {
    const order = await tx
      .select({ id: formCustomFields.id })
      .from(formCustomFields)
      .where(and(eq(formCustomFields.form, field.form), eq(formCustomFields.active, true)))
      .orderBy(asc(formCustomFields.sortOrder), asc(formCustomFields.createdAt));
    const ids = order.map((r) => r.id);
    const from = ids.indexOf(field.id);
    const to = input.direction === "up" ? from - 1 : from + 1;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    for (const [index, id] of ids.entries()) await tx.update(formCustomFields).set({ sortOrder: index + 1 }).where(eq(formCustomFields.id, id));
    await audit({ action: "form_field.reordered", entityType: "form_custom_field", entityId: field.id, metadata: { form: field.form, key: field.key, direction: input.direction, position: to + 1 }, tx });
  });
  return field;
}
