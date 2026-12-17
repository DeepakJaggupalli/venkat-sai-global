"use server";

import { revalidatePath } from "next/cache";

import type { CustomFieldForm } from "@/db/schema/form-custom-fields";
import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { createFieldSchema, fieldIdSchema, moveFieldSchema, updateFieldSchema } from "./schemas";
import { archiveField, createField, moveField, restoreField, updateField } from "./service";

/** Settings, Form fields: add, edit, archive, restore and order the extra questions (settings.manage). */

const PUBLIC_PATHS: Record<CustomFieldForm, string> = { cv: "/send-cv", requirement: "/employers/request", callback: "/call-back" };

function refresh(form: CustomFieldForm): void {
  revalidatePath("/admin/settings/forms");
  revalidatePath(PUBLIC_PATHS[form]);
}

async function staffManager() {
  await assertFeature("forms.custom_fields");
  return requireStaff("settings.manage");
}

export const createFieldAction = createFormAction(createFieldSchema, async (input) => {
  const ctx = await staffManager();
  const { id } = await createField(ctx, input);
  refresh(input.form);
  return ok({ id }, "Question added.");
});

export const updateFieldAction = createFormAction(updateFieldSchema, async (input) => {
  const ctx = await staffManager();
  const field = await updateField(ctx, input);
  refresh(field.form);
  return ok({ id: input.id }, "Question saved.");
});

export const archiveFieldAction = createAction(fieldIdSchema, async ({ id }) => {
  const ctx = await staffManager();
  const field = await archiveField(ctx, id);
  refresh(field.form);
  return ok(undefined, "Question archived. Earlier answers stay with each submission.");
});

export const restoreFieldAction = createAction(fieldIdSchema, async ({ id }) => {
  const ctx = await staffManager();
  const field = await restoreField(ctx, id);
  refresh(field.form);
  return ok(undefined, "Question restored. It is on the form again, at the end.");
});

export const moveFieldAction = createAction(moveFieldSchema, async (input) => {
  const ctx = await staffManager();
  const field = await moveField(ctx, input);
  refresh(field.form);
  return ok(undefined, input.direction === "up" ? "Moved up." : "Moved down.");
});
