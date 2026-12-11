"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { addOptOutForCv, addOptOutForPhone, removeOptOut } from "./opt-out-service";
import { BATCH_PERMISSIONS, batchPath, OPT_OUTS_PATH, OPT_OUT_SCOPE_PHRASES, TEMPLATE_EDIT_PERMISSION, TEMPLATES_PATH, WHATSAPP_PATH } from "./rules";
import {
  batchIdSchema,
  createBatchSchema,
  markRecipientSchema,
  optOutCvSchema,
  optOutPhoneSchema,
  ownTemplateSchema,
  recipientRefSchema,
  removeOptOutSchema,
  standardTemplateSchema,
  templateActiveSchema,
} from "./schemas";
import { closeBatch, createBatch, markOpenedAsSent, markRecipient, undoRecipient } from "./service";
import { saveOwnTemplate, saveStandardTemplate, setTemplateActive } from "./templates";

/**
 * Staff actions for WhatsApp send to many. Each one checks the switch, then the permissions (the service checks them
 * again), then calls the service. Results carry no phone numbers.
 */

const FEATURE = "ops.whatsapp_batches";

async function batchStaff() {
  await assertFeature(FEATURE);
  return requireStaff([...BATCH_PERMISSIONS]);
}

function revalidateBatch(batchId: string): void {
  revalidatePath(batchPath(batchId));
  revalidatePath(WHATSAPP_PATH);
}

export const createBatchAction = createFormAction(createBatchSchema, async (input) => {
  const ctx = await batchStaff();
  const { id } = await createBatch(ctx, input);
  revalidatePath(WHATSAPP_PATH);
  redirect(batchPath(id));
});

export const markRecipientAction = createAction(markRecipientSchema, async (input) => {
  const ctx = await batchStaff();
  const { remaining, optOutAdded } = await markRecipient(ctx, input);
  revalidateBatch(input.batchId);
  const done = input.status === "sent" ? "Marked as sent." : "Skipped.";
  return ok({ remaining }, optOutAdded ? `${done} The number is on the opt-out list.` : done);
});

export const undoRecipientAction = createAction(recipientRefSchema, async (input) => {
  const ctx = await batchStaff();
  const { optOutKept } = await undoRecipient(ctx, input);
  revalidateBatch(input.batchId);
  return ok(undefined, optOutKept ? "Back in the queue. The opt-out stays: remove it on the Opt-outs page only if the person asks." : "Back in the queue.");
});

export const markOpenedAsSentAction = createAction(batchIdSchema, async ({ batchId }) => {
  const ctx = await batchStaff();
  const { marked } = await markOpenedAsSent(ctx, batchId);
  revalidateBatch(batchId);
  return ok({ marked }, marked === 1 ? "1 person marked as sent." : `${marked} people marked as sent.`);
});

export const closeBatchAction = createAction(batchIdSchema, async ({ batchId }) => {
  const ctx = await batchStaff();
  await closeBatch(ctx, batchId);
  revalidateBatch(batchId);
  return ok(undefined, "Batch closed.");
});

async function templateStaff() {
  await assertFeature(FEATURE);
  return requireStaff(TEMPLATE_EDIT_PERMISSION);
}

export const saveOwnTemplateAction = createFormAction(ownTemplateSchema, async (input) => {
  const ctx = await templateStaff();
  const { ref } = await saveOwnTemplate(ctx, input);
  revalidatePath(TEMPLATES_PATH, "layout");
  return ok({ ref }, "Template saved.");
});

export const saveStandardTemplateAction = createFormAction(standardTemplateSchema, async (input) => {
  const ctx = await templateStaff();
  const { ref } = await saveStandardTemplate(ctx, input);
  revalidatePath(TEMPLATES_PATH, "layout");
  return ok({ ref }, "Template saved.");
});

export const setTemplateActiveAction = createAction(templateActiveSchema, async (input) => {
  const ctx = await templateStaff();
  await setTemplateActive(ctx, input);
  revalidatePath(TEMPLATES_PATH, "layout");
  return ok(undefined, input.active ? "Template restored: it is offered again." : "Template archived: it is no longer offered.");
});

export const addOptOutForPhoneAction = createFormAction(optOutPhoneSchema, async (input) => {
  const ctx = await batchStaff();
  const { scope } = await addOptOutForPhone(ctx, input);
  revalidatePath(OPT_OUTS_PATH);
  return ok(undefined, `Added to the opt-out list (${OPT_OUT_SCOPE_PHRASES[scope]}).`);
});

export const addOptOutForCvAction = createFormAction(optOutCvSchema, async (input) => {
  const ctx = await batchStaff();
  const { scope } = await addOptOutForCv(ctx, input);
  revalidatePath(`/admin/cv-submissions/${input.cvSubmissionId}`);
  revalidatePath(OPT_OUTS_PATH);
  return ok(undefined, `Opt-out recorded (${OPT_OUT_SCOPE_PHRASES[scope]}).`);
});

export const removeOptOutAction = createAction(removeOptOutSchema, async ({ id }) => {
  const ctx = await batchStaff();
  await removeOptOut(ctx, id);
  revalidatePath(OPT_OUTS_PATH);
  revalidatePath("/admin/cv-submissions/[id]", "page");
  return ok(undefined, "Opt-out removed. This number can get WhatsApp messages from staff again.");
});
