import "server-only";

import { and, asc, count, eq, isNull } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { currencies, employerQuoteLines, employerQuotes, requirementLines, requirementRequests } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { absoluteUrl, env } from "@/lib/env";
import { currencyMinorUnits, formatDate, formatMoney, fromMinorUnits, toMinorUnits } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { loadEmailLook } from "@/modules/branding/email-look";
import { saveDraftInvoiceTx } from "@/modules/commercial/invoices";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { sendEmail } from "@/modules/messaging";
import { activateEmployerContract, createEmployerContract } from "@/modules/organizations/employer";
import { invalidStateError, notFoundError, validationError } from "@/modules/organizations/errors";
import type { EmployerContractInput } from "@/modules/organizations/schemas";
import { setSetting } from "@/modules/settings";

import { buildQuoteLinkEmail } from "./email";
import { officeToday, quoteConfig, type QuoteRow } from "./queries";
import { addDaysIso, advanceInvoiceLines, issueInstant, lineAmountMinor, linkCapAt, minorToDecimalText, QUOTE_MAX_TOTAL_MINOR } from "./rules";
import type { QuoteFormInput, QuoteLineInput } from "./schemas";
import { quoteLink } from "./tokens";

/**
 * Staff writes for quotes (commercial.invoices; the service agreement also needs orgs.manage, which
 * createEmployerContract checks). Every write is audited. Nothing here approves a requirement, issues an invoice or
 * activates a contract on its own: each is a staff click. Tokens are never logged or audited.
 */

const WRITE = "commercial.invoices" as const;

function assertWriter(ctx: StaffContext): void {
  if (!staffCan(ctx, WRITE)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

async function lockQuote(tx: DbOrTx, quoteId: string): Promise<QuoteRow> {
  const [row] = await tx.select().from(employerQuotes).where(eq(employerQuotes.id, quoteId)).limit(1).for("update");
  if (!row) throw notFoundError("This quote could not be found.");
  return row;
}

type LineValues = Omit<typeof employerQuoteLines.$inferInsert, "quoteId">;

/** Lines in minor units; a trade line that is not this requirement's is dropped from the link (the label stays). */
async function lineValues(tx: DbOrTx, requirementId: string, currency: string, lines: QuoteLineInput[]): Promise<{ values: LineValues[]; totalMinor: number }> {
  const own = new Set((await tx.select({ id: requirementLines.id }).from(requirementLines).where(eq(requirementLines.requirementId, requirementId))).map((r) => r.id));
  const values = lines.map((line, index) => {
    const unitAmountMinor = toMinorUnits(line.unitAmount, currency);
    const workers = line.kind === "per_worker" ? (line.workers ?? 1) : null;
    return {
      kind: line.kind,
      label: line.label,
      workers,
      unitAmountMinor,
      amountMinor: lineAmountMinor({ kind: line.kind, workers, unitAmountMinor }),
      requirementLineId: line.requirementLineId && own.has(line.requirementLineId) ? line.requirementLineId : null,
      sortOrder: index,
    };
  });
  const totalMinor = values.reduce((sum, v) => sum + v.amountMinor, 0);
  if (!Number.isSafeInteger(totalMinor) || totalMinor > QUOTE_MAX_TOTAL_MINOR) throw validationError("The quote total is unrealistically large. Check the amounts.", { lines: ["Check the amounts"] });
  return { values, totalMinor };
}

async function assertCurrency(tx: DbOrTx, code: string): Promise<void> {
  const [row] = await tx.select({ code: currencies.code }).from(currencies).where(eq(currencies.code, code)).limit(1);
  if (!row) throw validationError("Choose a valid currency.", { currency: ["Choose a valid currency"] });
}

function quoteFields(input: QuoteFormInput) {
  return {
    title: input.title,
    currency: input.currency,
    validUntil: input.validUntil,
    paymentTermsDays: input.paymentTermsDays ?? null,
    advanceBasisPoints: input.advancePercent !== undefined ? Math.min(10_000, Math.max(1, Math.round(input.advancePercent * 100))) : null,
    replacementDays: input.replacementDays ?? null,
    recipientName: input.recipientName ?? null,
    recipientEmail: input.recipientEmail ?? null,
    terms: input.terms ?? null,
    taxNote: input.taxNote ?? null,
    internalNote: input.internalNote ?? null,
  };
}

/** A new draft quote for a requirement. */
export async function createQuote(ctx: StaffContext, input: QuoteFormInput): Promise<{ id: string; code: string }> {
  assertWriter(ctx);
  if (!input.requirementId) throw validationError("Open the quote from its requirement.");
  const requirementId = input.requirementId;
  return db.transaction(async (tx) => {
    const [requirement] = await tx.select({ id: requirementRequests.id, organizationId: requirementRequests.organizationId }).from(requirementRequests).where(eq(requirementRequests.id, requirementId)).limit(1);
    if (!requirement) throw notFoundError("This requirement could not be found.");
    await assertCurrency(tx, input.currency);
    const { values, totalMinor } = await lineValues(tx, requirement.id, input.currency, input.lines);
    const code = await nextCode("QTE", { tx });
    const [row] = await tx
      .insert(employerQuotes)
      .values({ code, requirementId: requirement.id, organizationId: requirement.organizationId, ...quoteFields(input), totalMinor, status: "draft", createdByUserId: ctx.user.id })
      .returning({ id: employerQuotes.id });
    await tx.insert(employerQuoteLines).values(values.map((v) => ({ ...v, quoteId: row!.id })));
    await audit({ action: "quote.created", entityType: "employer_quote", entityId: row!.id, organizationId: requirement.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code, currency: input.currency, totalMinor, lines: values.length }, tx });
    return { id: row!.id, code };
  });
}

/** Edit a draft (the employer has not seen it yet). */
export async function updateQuote(ctx: StaffContext, input: QuoteFormInput): Promise<{ id: string }> {
  assertWriter(ctx);
  if (!input.id) throw validationError("This quote could not be found.");
  const quoteId = input.id;
  return db.transaction(async (tx) => {
    const quote = await lockQuote(tx, quoteId);
    if (quote.status !== "draft") throw invalidStateError("Only a draft can be edited. Make a revised quote instead.");
    await assertCurrency(tx, input.currency);
    const { values, totalMinor } = await lineValues(tx, quote.requirementId, input.currency, input.lines);
    await tx.update(employerQuotes).set({ ...quoteFields(input), totalMinor }).where(eq(employerQuotes.id, quote.id));
    await tx.delete(employerQuoteLines).where(eq(employerQuoteLines.quoteId, quote.id));
    await tx.insert(employerQuoteLines).values(values.map((v) => ({ ...v, quoteId: quote.id })));
    await audit({ action: "quote.updated", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code, currency: input.currency, totalMinor, lines: values.length }, tx });
    return { id: quote.id };
  });
}

/** Drafts may be deleted (never a quote that was sent: business record). */
export async function deleteDraftQuote(ctx: StaffContext, quoteId: string): Promise<{ requirementId: string }> {
  assertWriter(ctx);
  return db.transaction(async (tx) => {
    const quote = await lockQuote(tx, quoteId);
    if (quote.status !== "draft") throw invalidStateError("Only a draft can be deleted. Withdraw a quote that was sent.");
    await tx.delete(employerQuotes).where(eq(employerQuotes.id, quote.id));
    await audit({ action: "quote.draft_deleted", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code }, tx });
    return { requirementId: quote.requirementId };
  });
}

export type IssuedQuoteLink = { url: string; expiresAt: string };

/**
 * Send (draft → sent) or share again: a new link version, so every older copy stops working. Needs the employer's
 * email (the acceptance code goes there), a validity date from today and a total. Sending a revised quote withdraws
 * the quote it replaces when that one is still waiting.
 */
export async function shareQuote(ctx: StaffContext, quoteId: string, now: Date = new Date()): Promise<IssuedQuoteLink & { again: boolean }> {
  assertWriter(ctx);
  const { linkDays } = await quoteConfig();
  return db.transaction(async (tx) => {
    const quote = await lockQuote(tx, quoteId);
    if (quote.status !== "draft" && quote.status !== "sent") throw invalidStateError("This quote can no longer be shared.");
    if (!quote.recipientEmail) throw invalidStateError("Add the employer's email first: the acceptance code is sent there.");
    if (quote.validUntil < officeToday(now)) throw invalidStateError("The validity date has passed. Make a revised quote with a new date.");
    const [lines] = await tx.select({ n: count() }).from(employerQuoteLines).where(eq(employerQuoteLines.quoteId, quote.id));
    if (!Number(lines?.n ?? 0) || quote.totalMinor <= 0) throw invalidStateError("Add the fees first: the quote total is zero.");
    const issuedAt = issueInstant(now);
    const version = quote.linkVersion + 1;
    await tx
      .update(employerQuotes)
      .set({ status: "sent", linkVersion: version, linkIssuedAt: issuedAt, sentAt: quote.sentAt ?? issuedAt, sentByUserId: quote.sentByUserId ?? ctx.user.id })
      .where(eq(employerQuotes.id, quote.id));
    if (quote.status === "draft" && quote.replacesQuoteId) {
      const replaced = await tx
        .update(employerQuotes)
        .set({ status: "withdrawn", withdrawnAt: now, withdrawnByUserId: ctx.user.id })
        .where(and(eq(employerQuotes.id, quote.replacesQuoteId), eq(employerQuotes.status, "sent")))
        .returning({ id: employerQuotes.id, code: employerQuotes.code });
      for (const r of replaced) {
        await audit({ action: "quote.withdrawn", entityType: "employer_quote", entityId: r.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: r.code, replacedBy: quote.code }, tx });
      }
    }
    const again = quote.linkVersion > 0;
    await audit({ action: again ? "quote.shared_again" : "quote.sent", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code, version, linkDays }, tx });
    return { ...quoteLink(quote.id, issuedAt, version, linkDays), again };
  });
}

/** Stop the link at once (every copy stops working). The quote stays open in the Employer Portal; share again for a new link. */
export async function stopQuoteLink(ctx: StaffContext, quoteId: string): Promise<void> {
  assertWriter(ctx);
  await db.transaction(async (tx) => {
    const quote = await lockQuote(tx, quoteId);
    if (!quote.linkIssuedAt) throw invalidStateError("This quote has no working link.");
    await tx.update(employerQuotes).set({ linkVersion: quote.linkVersion + 1, linkIssuedAt: null }).where(eq(employerQuotes.id, quote.id));
    await audit({ action: "quote.link_stopped", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code, version: quote.linkVersion + 1 }, tx });
  });
}

async function workingLink(quote: QuoteRow, now: Date): Promise<IssuedQuoteLink> {
  const { linkDays } = await quoteConfig();
  if (!quote.linkIssuedAt || quote.linkVersion < 1) throw invalidStateError("This quote has no working link. Share it first.");
  if (linkCapAt(quote.linkIssuedAt, linkDays).getTime() <= now.getTime()) throw invalidStateError("The link has expired. Share again for a new link.");
  return quoteLink(quote.id, quote.linkIssuedAt, quote.linkVersion, linkDays);
}

/** The current link again (same URL every time) for Copy link and WhatsApp (commercial.view is enough to copy). */
export async function currentQuoteLink(ctx: StaffContext, quoteId: string, now: Date = new Date()): Promise<IssuedQuoteLink> {
  if (!staffCan(ctx, "commercial.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [quote] = await db.select().from(employerQuotes).where(eq(employerQuotes.id, quoteId)).limit(1);
  if (!quote) throw notFoundError("This quote could not be found.");
  return workingLink(quote, now);
}

/** Email the current link to the quote's recipient (branded email). At most 3 per quote in 10 minutes. */
export async function emailQuoteLink(ctx: StaffContext, quoteId: string, now: Date = new Date()): Promise<{ to: string }> {
  assertWriter(ctx);
  const [quote] = await db.select().from(employerQuotes).where(eq(employerQuotes.id, quoteId)).limit(1);
  if (!quote) throw notFoundError("This quote could not be found.");
  if (quote.status !== "sent") throw invalidStateError("Only a quote waiting for the employer can be emailed.");
  if (!quote.recipientEmail) throw invalidStateError("Add the employer's email first.");
  const link = await workingLink(quote, now);
  if (!(await rateLimit(`quote-email:${quote.id}`, 3, 600)).allowed) throw invalidStateError("The link was emailed a few times just now. Please wait a few minutes.");
  const email = buildQuoteLinkEmail({
    appUrl: absoluteUrl("").replace(/\/+$/, ""),
    look: await loadEmailLook(),
    timeZone: env().DEFAULT_TIMEZONE,
    recipientName: quote.recipientName,
    quoteCode: quote.code,
    title: quote.title,
    total: formatMoney(quote.totalMinor, quote.currency),
    validUntil: formatDate(`${quote.validUntil}T00:00:00.000Z`, { timeZone: "UTC" }),
    url: link.url,
  });
  const sent = await sendEmail({ to: quote.recipientEmail, subject: email.subject, html: email.html, text: email.text, tags: ["quote-link"] });
  if (!sent.ok) throw invalidStateError("The email could not be sent. Copy the link and send it on WhatsApp instead.");
  await audit({ action: "quote.link_emailed", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code } });
  return { to: quote.recipientEmail };
}

/** Take back a quote that was sent (the link then says so). */
export async function withdrawQuote(ctx: StaffContext, input: { id: string; reason?: string }): Promise<void> {
  assertWriter(ctx);
  await db.transaction(async (tx) => {
    const quote = await lockQuote(tx, input.id);
    if (quote.status !== "sent") throw invalidStateError(quote.status === "draft" ? "A draft was never sent: delete it instead." : "Only a quote waiting for the employer can be withdrawn.");
    await tx.update(employerQuotes).set({ status: "withdrawn", withdrawnAt: new Date(), withdrawnByUserId: ctx.user.id, acceptCodeHash: null, acceptCodeExpiresAt: null }).where(eq(employerQuotes.id, quote.id));
    await audit({ action: "quote.withdrawn", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code, reason: input.reason ?? null }, tx });
  });
}

/** A new draft copied from a sent, declined, withdrawn or expired quote (replacesQuoteId), valid from today. */
export async function reviseQuote(ctx: StaffContext, quoteId: string): Promise<{ id: string; code: string }> {
  assertWriter(ctx);
  const { validDays } = await quoteConfig();
  return db.transaction(async (tx) => {
    const quote = await lockQuote(tx, quoteId);
    if (quote.status === "draft" || quote.status === "accepted") throw invalidStateError(quote.status === "draft" ? "Edit the draft instead." : "An accepted quote cannot be revised.");
    const [pending] = await tx.select({ code: employerQuotes.code }).from(employerQuotes).where(and(eq(employerQuotes.replacesQuoteId, quote.id), eq(employerQuotes.status, "draft"))).limit(1);
    if (pending) throw invalidStateError(`A revised draft already exists: ${pending.code}.`);
    const lines = await tx.select().from(employerQuoteLines).where(eq(employerQuoteLines.quoteId, quote.id)).orderBy(asc(employerQuoteLines.sortOrder));
    const code = await nextCode("QTE", { tx });
    const [row] = await tx
      .insert(employerQuotes)
      .values({
        code,
        requirementId: quote.requirementId,
        organizationId: quote.organizationId,
        replacesQuoteId: quote.id,
        title: quote.title,
        currency: quote.currency,
        totalMinor: quote.totalMinor,
        validUntil: addDaysIso(officeToday(), validDays),
        paymentTermsDays: quote.paymentTermsDays,
        advanceBasisPoints: quote.advanceBasisPoints,
        replacementDays: quote.replacementDays,
        terms: quote.terms,
        taxNote: quote.taxNote,
        recipientName: quote.recipientName,
        recipientEmail: quote.recipientEmail,
        internalNote: quote.internalNote,
        status: "draft",
        createdByUserId: ctx.user.id,
      })
      .returning({ id: employerQuotes.id });
    if (lines.length) {
      await tx.insert(employerQuoteLines).values(
        lines.map((l) => ({ quoteId: row!.id, requirementLineId: l.requirementLineId, kind: l.kind, label: l.label, workers: l.workers, unitAmountMinor: l.unitAmountMinor, amountMinor: l.amountMinor, sortOrder: l.sortOrder })),
      );
    }
    await audit({ action: "quote.revised", entityType: "employer_quote", entityId: row!.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code, replaces: quote.code }, tx });
    return { id: row!.id, code };
  });
}

async function acceptedQuote(quoteId: string): Promise<QuoteRow & { organizationId: string }> {
  const [quote] = await db.select().from(employerQuotes).where(eq(employerQuotes.id, quoteId)).limit(1);
  if (!quote) throw notFoundError("This quote could not be found.");
  if (quote.status !== "accepted" || !quote.acceptedAt) throw invalidStateError("Only an accepted quote can be turned into an agreement or an invoice.");
  if (!quote.organizationId) throw invalidStateError("Link the requirement to the employer's organisation first.");
  return { ...quote, organizationId: quote.organizationId };
}

/**
 * The service agreement: a draft employer contract (managed recruitment) with the quote's fees, payment terms,
 * replacement period and terms, signed by the person who accepted. Staff activate it with a second click.
 */
export async function makeServiceAgreement(ctx: StaffContext, quoteId: string): Promise<{ contractId: string }> {
  assertWriter(ctx);
  if (!staffCan(ctx, "orgs.manage")) throw new ActionError("Making a service agreement also needs permission to manage organisations.", { code: "forbidden" });
  const quote = await acceptedQuote(quoteId);
  if (quote.contractId) throw invalidStateError("The service agreement was already made.");
  if (!(await rateLimit(`quote-agreement:${quote.id}`, 1, 15)).allowed) throw invalidStateError("Already working on it. Refresh the page in a moment.");
  const lines = await db.select().from(employerQuoteLines).where(eq(employerQuoteLines.quoteId, quote.id)).orderBy(asc(employerQuoteLines.sortOrder));
  const acceptedOn = officeToday(quote.acceptedAt!);
  const input: EmployerContractInput = {
    contractType: "managed_recruitment",
    title: quote.title,
    reference: quote.code,
    startsOn: acceptedOn,
    autoRenew: false,
    terms: {
      currency: quote.currency,
      fees: lines.map((l) => ({
        label: l.label.slice(0, 120),
        model: l.kind === "per_worker" ? ("per_hire" as const) : ("flat_fee" as const),
        amount: fromMinorUnits(l.unitAmountMinor, quote.currency),
        ...(l.kind === "per_worker" && l.workers ? { notes: `${l.workers} ${l.workers === 1 ? "worker" : "workers"}` } : {}),
      })),
      ...(quote.paymentTermsDays !== null ? { paymentTermsDays: quote.paymentTermsDays } : {}),
      ...(quote.replacementDays !== null ? { sla: { replacementGuaranteeDays: quote.replacementDays } } : {}),
      ...(quote.terms ? { notes: quote.terms.slice(0, 2000) } : {}),
    },
    signedOn: acceptedOn,
    signedByName: quote.acceptedName ?? undefined,
  };
  const contract = await createEmployerContract(ctx, quote.organizationId, input);
  const linked = await db.update(employerQuotes).set({ contractId: contract.id }).where(and(eq(employerQuotes.id, quote.id), isNull(employerQuotes.contractId))).returning({ id: employerQuotes.id });
  await audit({ action: "quote.agreement_made", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code, contractId: contract.id, linked: linked.length > 0 } });
  return { contractId: contract.id };
}

/** Activate the draft agreement made from the quote (orgs.manage, checked by the contract service). */
export async function activateServiceAgreement(ctx: StaffContext, quoteId: string): Promise<void> {
  assertWriter(ctx);
  const quote = await acceptedQuote(quoteId);
  if (!quote.contractId) throw invalidStateError("Make the service agreement first.");
  await activateEmployerContract(ctx, quote.contractId);
}

/**
 * The advance invoice: a draft in the invoice editor (buyer = the organisation, the quote's currency) with each line at
 * the advance share, or the full lines when there is no advance. Staff check and issue it there; linking it to the
 * requirement's revenue stays the Costs and profit step after issue.
 */
export async function makeAdvanceInvoice(ctx: StaffContext, quoteId: string): Promise<{ invoiceId: string }> {
  assertWriter(ctx);
  return db.transaction(async (tx) => {
    const quote = await lockQuote(tx, quoteId);
    if (quote.status !== "accepted") throw invalidStateError("Only an accepted quote can be invoiced from here.");
    if (!quote.organizationId) throw invalidStateError("Link the requirement to the employer's organisation first.");
    if (quote.advanceInvoiceId) throw invalidStateError("The invoice was already made from this quote.");
    const lines = await tx.select().from(employerQuoteLines).where(eq(employerQuoteLines.quoteId, quote.id)).orderBy(asc(employerQuoteLines.sortOrder));
    const digits = currencyMinorUnits(quote.currency);
    const plan = advanceInvoiceLines(lines, quote.advanceBasisPoints);
    const invoice = await saveDraftInvoiceTx(tx, ctx.user.id, {
      organizationId: quote.organizationId,
      currency: quote.currency,
      lines: plan.map((l) => ({ description: l.description.slice(0, 300), quantity: l.quantity, unitAmount: minorToDecimalText(l.unitAmountMinor, digits) })),
      // The quote code goes in the notes only: "Purchase order" is the buyer's own number, never ours.
      notes: `As agreed in quote ${quote.code}.`,
      ...(quote.paymentTermsDays !== null ? { dueDays: Math.min(120, quote.paymentTermsDays) } : {}),
      taxTreatment: "auto",
    });
    await tx.update(employerQuotes).set({ advanceInvoiceId: invoice.id }).where(eq(employerQuotes.id, quote.id));
    await audit({ action: "quote.invoice_made", entityType: "employer_quote", entityId: quote.id, organizationId: quote.organizationId, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: quote.code, invoiceId: invoice.id, advanceBasisPoints: quote.advanceBasisPoints }, tx });
    return { invoiceId: invoice.id };
  });
}

/** The standard terms put on each new quote (settings.manage). */
export async function saveStandardTerms(ctx: StaffContext, terms: string | undefined): Promise<void> {
  if (!staffCan(ctx, "settings.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  await setSetting("quotes.standard_terms", terms ?? "", ctx.user.id);
  await audit({ action: "quote.standard_terms_saved", entityType: "platform_setting", entityId: null, actorUserId: ctx.user.id, actorType: "staff", metadata: { length: (terms ?? "").length } });
}
