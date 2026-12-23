"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { requireOrgMember, requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { acceptViaLink, acceptViaPortal, declineViaLink, declineViaPortal, sendAcceptCode } from "./public";
import { QUOTE_AGREEMENT_FEATURE, QUOTE_INVOICE_FEATURE, QUOTE_LINK_FEATURES, QUOTE_PORTAL_FEATURES, QUOTES_ADMIN_PATH, QUOTES_FEATURE, QUOTES_PORTAL_PATH, quoteAdminPath, quotePortalPath } from "./rules";
import { linkAcceptSchema, linkDeclineSchema, linkSendCodeSchema, portalAcceptSchema, portalDeclineSchema, quoteFormSchema, quoteIdSchema, standardTermsSchema, withdrawQuoteSchema } from "./schemas";
import {
  activateServiceAgreement,
  createQuote,
  currentQuoteLink,
  deleteDraftQuote,
  emailQuoteLink,
  makeAdvanceInvoice,
  makeServiceAgreement,
  reviseQuote,
  saveStandardTerms,
  shareQuote,
  stopQuoteLink,
  updateQuote,
  withdrawQuote,
} from "./service";

/** Thin Server Actions: authorise, check the switches, call the service, refresh the pages that show the quote. */

async function staffWriter() {
  const ctx = await requireStaff("commercial.invoices");
  await assertFeature(QUOTES_FEATURE);
  return ctx;
}

function refresh(quoteId?: string, requirementId?: string): void {
  revalidatePath(QUOTES_ADMIN_PATH);
  if (quoteId) {
    revalidatePath(quoteAdminPath(quoteId));
    revalidatePath(quotePortalPath(quoteId));
  }
  if (requirementId) revalidatePath(`/admin/requirements/${requirementId}`);
  revalidatePath(QUOTES_PORTAL_PATH);
}

// Staff ----------------------------------------------------------------------------------------------------------------

export const saveQuoteAction = createFormAction(quoteFormSchema, async (input) => {
  const ctx = await staffWriter();
  if (input.id) {
    const { id } = await updateQuote(ctx, input);
    refresh(id);
    return ok({ id }, "Draft saved.");
  }
  const created = await createQuote(ctx, input);
  refresh(created.id, input.requirementId);
  return ok({ id: created.id }, `Quote ${created.code} saved as a draft.`);
});

export const deleteDraftQuoteAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await staffWriter();
  const { requirementId } = await deleteDraftQuote(ctx, id);
  refresh(undefined, requirementId);
  return ok(undefined, "Draft deleted.");
});

export const shareQuoteAction = createAction(quoteIdSchema, async ({ id }) => {
  // Sending works while quote links are off too: the Employer Portal shows sent quotes (the link page stays off).
  const ctx = await staffWriter();
  const link = await shareQuote(ctx, id);
  refresh(id);
  return ok({ url: link.url, expiresAt: link.expiresAt }, link.again ? "New link made. The old link stopped working." : "Quote sent.");
});

export const stopQuoteLinkAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await staffWriter();
  await stopQuoteLink(ctx, id);
  refresh(id);
  return ok(undefined, "Link stopped.");
});

export const quoteLinkAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await requireStaff("commercial.view");
  await assertFeature(...QUOTE_LINK_FEATURES);
  const link = await currentQuoteLink(ctx, id);
  return ok(link);
});

export const emailQuoteLinkAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await staffWriter();
  await assertFeature(...QUOTE_LINK_FEATURES);
  const { to } = await emailQuoteLink(ctx, id);
  return ok(undefined, `Link emailed to ${to}.`);
});

export const withdrawQuoteAction = createFormAction(withdrawQuoteSchema, async (input) => {
  const ctx = await staffWriter();
  await withdrawQuote(ctx, input);
  refresh(input.id);
  return ok(undefined, "Quote withdrawn.");
});

export const reviseQuoteAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await staffWriter();
  const revised = await reviseQuote(ctx, id);
  refresh(id);
  return ok({ id: revised.id }, `Revised draft ${revised.code} made. Check it and send it.`);
});

export const makeServiceAgreementAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await staffWriter();
  await assertFeature(QUOTE_AGREEMENT_FEATURE);
  await makeServiceAgreement(ctx, id);
  refresh(id);
  return ok(undefined, "Service agreement saved as a draft. Check it, then activate it.");
});

export const activateServiceAgreementAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await staffWriter();
  await assertFeature(QUOTE_AGREEMENT_FEATURE);
  await activateServiceAgreement(ctx, id);
  refresh(id);
  return ok(undefined, "Service agreement activated.");
});

export const makeAdvanceInvoiceAction = createAction(quoteIdSchema, async ({ id }) => {
  const ctx = await staffWriter();
  await assertFeature(QUOTE_INVOICE_FEATURE);
  const { invoiceId } = await makeAdvanceInvoice(ctx, id);
  refresh(id);
  revalidatePath("/admin/commercial/invoices");
  return ok({ invoiceId }, "Draft invoice made. Check it in the invoice editor and issue it there.");
});

export const saveStandardTermsAction = createFormAction(standardTermsSchema, async ({ terms }) => {
  const ctx = await requireStaff("settings.manage");
  await assertFeature(QUOTES_FEATURE);
  await saveStandardTerms(ctx, terms);
  revalidatePath(QUOTES_ADMIN_PATH);
  return ok(undefined, "Standard terms saved. New quotes start with them.");
});

// Private link (no account: the signed token in the form is the credential; rate-limited in the service) --------------

async function linkMeta() {
  await assertFeature(...QUOTE_LINK_FEATURES);
  const meta = await getRequestMeta();
  return { ipHash: meta.ipHash };
}

export const sendQuoteCodeAction = createFormAction(linkSendCodeSchema, async (input) => {
  const meta = await linkMeta();
  const sent = await sendAcceptCode(input, meta);
  return ok(sent, `We sent a code to ${sent.sentTo}. It works for ${sent.minutes} minutes.`);
});

export const acceptQuoteLinkAction = createFormAction(linkAcceptSchema, async (input) => {
  const meta = await linkMeta();
  const { code } = await acceptViaLink(input, meta);
  return ok({ code }, `Thank you. Quote ${code} is accepted. Venkat Sai Global will contact you about the next steps.`);
});

export const declineQuoteLinkAction = createFormAction(linkDeclineSchema, async (input) => {
  const meta = await linkMeta();
  const { code } = await declineViaLink(input, meta);
  return ok({ code }, `Thank you. We noted that quote ${code} does not suit you.`);
});

// Employer Portal ------------------------------------------------------------------------------------------------------

async function portalMember() {
  const ctx = await requireOrgMember("employer", "employer.billing.manage");
  await assertFeature(...QUOTE_PORTAL_FEATURES);
  return ctx;
}

export const acceptQuotePortalAction = createFormAction(portalAcceptSchema, async (input) => {
  const ctx = await portalMember();
  const { code } = await acceptViaPortal(ctx, input);
  refresh(input.id);
  return ok({ code }, `Quote ${code} accepted. Venkat Sai Global will contact you about the next steps.`);
});

export const declineQuotePortalAction = createFormAction(portalDeclineSchema, async (input) => {
  const ctx = await portalMember();
  const { code } = await declineViaPortal(ctx, input);
  refresh(input.id);
  return ok({ code }, `Thank you. We noted that quote ${code} does not suit you.`);
});
