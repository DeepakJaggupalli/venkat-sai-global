import "server-only";

import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";

import { db, type DbOrTx } from "@/db";
import { employerQuotes, requirementRequests } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { hmacToken, randomNumericCode, safeEqual } from "@/lib/crypto";
import { absoluteUrl, env } from "@/lib/env";
import { maskEmail } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request";
import { audit } from "@/modules/audit";
import { loadEmailLook } from "@/modules/branding/email-look";
import { isLinkPreviewBot } from "@/modules/employer-shortlists/rules";
import { orgCan, type OrgContext } from "@/modules/identity/authz";
import { sendEmail } from "@/modules/messaging";
import { notifyStaff } from "@/modules/notifications";
import { isUniqueViolation, notFoundError } from "@/modules/organizations/errors";
import { featureOff, featureOn } from "@/modules/settings/feature-gate";

import { buildQuoteCodeEmail } from "./email";
import { loadQuoteForLink, officeToday, quoteConfig, type QuoteRow, type QuoteView } from "./queries";
import { isOpenForAnswer, isQuoteExpired, linkCapAt, QUOTE_ALERT_FEATURE, QUOTE_LINK_FEATURES, QUOTE_PORTAL_FEATURES, quoteAdminPath } from "./rules";
import type { LinkAcceptInput, LinkDeclineInput, LinkSendCodeInput, PortalAcceptInput, PortalDeclineInput } from "./schemas";
import { readQuoteToken, type QuoteTokenClaims } from "./tokens";

/**
 * The employer's answer to a quote: on the private link (no account: the signed token plus a one-time code emailed to
 * the quote's recipient) or in the Employer Portal (employer.billing.manage; the session is the confirmation). Every
 * write re-reads the quote under its row lock and re-checks the link version, the validity date and the status. Codes
 * are stored as an HMAC only, never logged; the accepting IP is stored as a hash. Acceptance never changes the
 * requirement's status, never issues an invoice and never activates a contract: staff do that.
 */

const OPEN_DEDUPE_SECONDS = 30 * 60;
const RESEND_SECONDS = 60;
const LIMITS = {
  page: [60, 600],
  codePerIp: [6, 3600],
  codePerQuote: [5, 3600],
  answerPerIp: [20, 3600],
  answerPerQuote: [12, 900],
} as const satisfies Record<string, readonly [number, number]>;

async function limited(key: string, [limit, windowSeconds]: readonly [number, number]): Promise<boolean> {
  return !(await rateLimit(key, limit, windowSeconds)).allowed;
}

const codeHash = (code: string, quoteId: string) => hmacToken(code, `quote-accept:${quoteId}`);

type LinkProblem = "invalid" | "stopped" | "expired";

function linkProblem(row: QuoteRow | null, claims: QuoteTokenClaims, linkDays: number, now: Date): LinkProblem | null {
  if (!row || row.status === "draft" || row.linkVersion === 0 || claims.version > row.linkVersion) return "invalid";
  if (claims.version < row.linkVersion || !row.linkIssuedAt) return "stopped";
  if (claims.pastCap || linkCapAt(row.linkIssuedAt, linkDays).getTime() <= now.getTime()) return "expired";
  return null;
}

function linkError(problem: LinkProblem): ActionError {
  if (problem === "expired") return new ActionError("This quote link has expired. Please message Venkat Sai Global for a new link.", { code: "expired" });
  return new ActionError("This quote link no longer works. Please message Venkat Sai Global for the current link.", { code: "not_found" });
}

/** Why the employer cannot answer now, or null. */
function answerProblem(row: QuoteRow, now: Date): ActionError | null {
  if (row.status === "accepted") return new ActionError("This quote was already accepted.", { code: "accepted" });
  if (row.status === "declined") return new ActionError("This quote was declined. Please message us if you would like a new quote.", { code: "declined" });
  if (row.status === "withdrawn") return new ActionError("Venkat Sai Global withdrew this quote. Please message us for the current one.", { code: "withdrawn" });
  if (isQuoteExpired(row, officeToday(now))) return new ActionError("This quote is past its validity date. Please message us for a new quote.", { code: "expired" });
  if (!isOpenForAnswer(row, officeToday(now))) return new ActionError("This quote cannot be answered.", { code: "closed" });
  return null;
}

async function lockQuote(tx: DbOrTx, quoteId: string): Promise<QuoteRow | null> {
  const [row] = await tx.select().from(employerQuotes).where(eq(employerQuotes.id, quoteId)).limit(1).for("update");
  return row ?? null;
}

const SWITCHED_OFF = () => new ActionError("Online quotes are switched off at the moment. Please message Venkat Sai Global on WhatsApp.", { code: "feature_off" });
const TOO_MANY = () => new ActionError("Too many tries in a short time. Please wait a few minutes and try again.", { code: "rate_limited" });
const ALREADY_ACCEPTED = () => new ActionError("Another quote for this requirement was already accepted. Please message Venkat Sai Global.", { code: "conflict" });

// ---------------------------------------------------------------------------------------------------------------------
// The private link page
// ---------------------------------------------------------------------------------------------------------------------

export type QuoteLinkNotice = "expired" | "stopped" | "withdrawn" | "busy" | "preview";
export type QuoteLinkPage = { kind: "notice"; notice: QuoteLinkNotice } | { kind: "open"; view: QuoteView; codeSent: boolean };

/**
 * Link previews get a notice without data, then the page rate limit, the token (forged or unknown → 404) and the
 * link's state. A view is counted (lastViewedAt) at most once per 30 minutes per IP hash.
 */
export async function loadQuoteLinkPage(token: string, now: Date = new Date()): Promise<QuoteLinkPage> {
  const meta = await getRequestMeta();
  if (isLinkPreviewBot(meta.userAgent)) return { kind: "notice", notice: "preview" };
  if (await limited(`quote-page:${meta.ipHash ?? "unknown"}`, LIMITS.page)) return { kind: "notice", notice: "busy" };
  const claims = readQuoteToken(token, now);
  if (!claims) notFound();
  const [loaded, { linkDays }] = await Promise.all([loadQuoteForLink(claims.quoteId, now), quoteConfig()]);
  const problem = linkProblem(loaded?.row ?? null, claims, linkDays, now);
  if (problem === "invalid" || !loaded) notFound();
  if (problem) return { kind: "notice", notice: problem };
  if (loaded.row.status === "withdrawn") return { kind: "notice", notice: "withdrawn" };
  if (!(await limited(`quote-open:${loaded.row.id}:${meta.ipHash ?? "unknown"}`, [1, OPEN_DEDUPE_SECONDS]))) {
    await db.update(employerQuotes).set({ lastViewedAt: now }).where(eq(employerQuotes.id, loaded.row.id));
  }
  const codeSent = Boolean(loaded.row.acceptCodeHash && loaded.row.acceptCodeExpiresAt && loaded.row.acceptCodeExpiresAt.getTime() > now.getTime());
  return { kind: "open", view: loaded.view, codeSent };
}

// ---------------------------------------------------------------------------------------------------------------------
// Link: send the code, accept, decline
// ---------------------------------------------------------------------------------------------------------------------

export type RequestFacts = { ipHash: string | null };

async function linkGuards(token: string, meta: RequestFacts, kind: "code" | "answer"): Promise<QuoteTokenClaims> {
  if (await featureOff(...QUOTE_LINK_FEATURES)) throw SWITCHED_OFF();
  if (await limited(`quote-${kind}-ip:${meta.ipHash ?? "unknown"}`, kind === "code" ? LIMITS.codePerIp : LIMITS.answerPerIp)) throw TOO_MANY();
  const claims = readQuoteToken(token);
  if (!claims) throw linkError("invalid");
  if (await limited(`quote-${kind}-quote:${claims.quoteId}`, kind === "code" ? LIMITS.codePerQuote : LIMITS.answerPerQuote)) throw TOO_MANY();
  return claims;
}

/** Step 1: email a 6-digit code to the quote's recipient. Returns the masked address. */
export async function sendAcceptCode(input: LinkSendCodeInput, meta: RequestFacts, now: Date = new Date()): Promise<{ sentTo: string; minutes: number }> {
  const claims = await linkGuards(input.token, meta, "code");
  const config = await quoteConfig();
  const code = randomNumericCode(6);
  const quote = await db.transaction(async (tx) => {
    const row = await lockQuote(tx, claims.quoteId);
    const problem = linkProblem(row, claims, config.linkDays, now);
    if (problem || !row) throw linkError(problem ?? "invalid");
    const closed = answerProblem(row, now);
    if (closed) throw closed;
    if (!row.recipientEmail) throw new ActionError("This quote has no email to send the code to. Please message Venkat Sai Global.", { code: "no_email" });
    if (row.acceptCodeSentAt && now.getTime() - row.acceptCodeSentAt.getTime() < RESEND_SECONDS * 1000) {
      throw new ActionError("A code was sent less than a minute ago. Please check your email, or wait a minute and ask again.", { code: "rate_limited" });
    }
    await tx
      .update(employerQuotes)
      .set({ acceptCodeHash: codeHash(code, row.id), acceptCodeExpiresAt: new Date(now.getTime() + config.codeMinutes * 60_000), acceptCodeTries: 0, acceptCodeSentAt: now })
      .where(eq(employerQuotes.id, row.id));
    await audit({ action: "quote.accept_code_sent", entityType: "employer_quote", entityId: row.id, organizationId: row.organizationId, actorUserId: null, actorType: "anonymous", metadata: { code: row.code, name: input.name }, tx });
    return { id: row.id, code: row.code, to: row.recipientEmail };
  });
  const email = buildQuoteCodeEmail({ appUrl: absoluteUrl("").replace(/\/+$/, ""), look: await loadEmailLook(), timeZone: env().DEFAULT_TIMEZONE, quoteCode: quote.code, code, minutes: config.codeMinutes });
  const sent = await sendEmail({ to: quote.to, subject: email.subject, html: email.html, text: email.text, tags: ["quote-code"] });
  if (!sent.ok) throw new ActionError("We could not send the code just now. Please try again in a few minutes, or message us on WhatsApp.", { code: "send_failed" });
  return { sentTo: maskEmail(quote.to), minutes: config.codeMinutes };
}

type Responder = { via: "link"; ipHash: string | null } | { via: "portal"; userId: string; email: string; organizationId: string };

async function tellStaff(tx: DbOrTx, row: QuoteRow, answer: "accepted" | "declined", reason: string | null): Promise<void> {
  if (!(await featureOn(QUOTE_ALERT_FEATURE))) return;
  const [req] = await tx.select({ code: requirementRequests.code, organizationName: requirementRequests.organizationName }).from(requirementRequests).where(eq(requirementRequests.id, row.requirementId)).limit(1);
  const loaded = await loadQuoteForLink(row.id, new Date(), tx);
  await notifyStaff(
    {
      event: "quote.responded",
      permission: "commercial.view",
      data: {
        quoteCode: row.code,
        requirementCode: req?.code ?? "",
        organisation: loaded?.view.organizationName ?? req?.organizationName ?? "the employer",
        answer,
        accepted: answer === "accepted",
        declined: answer === "declined",
        reason: reason ?? "",
      },
      link: quoteAdminPath(row.id),
      organizationId: row.organizationId,
      dedupeKey: `quote-responded:${row.id}`,
    },
    { tx },
  );
}

/** Accepted: frozen, with who accepted and how; the quote total is also written to the requirement's quote (audit). */
async function markAccepted(tx: DbOrTx, row: QuoteRow, person: { name: string; designation?: string; email: string }, who: Responder, now: Date): Promise<void> {
  await tx
    .update(employerQuotes)
    .set({
      status: "accepted",
      acceptedVia: who.via,
      acceptedName: person.name,
      acceptedEmail: person.email.toLowerCase(),
      acceptedDesignation: person.designation ?? null,
      acceptedAt: now,
      acceptedByUserId: who.via === "portal" ? who.userId : null,
      acceptIpHash: who.via === "link" ? who.ipHash : null,
      acceptCodeHash: null,
      acceptCodeExpiresAt: null,
    })
    .where(eq(employerQuotes.id, row.id));
  await tx.update(requirementRequests).set({ quotedFeeMinor: row.totalMinor, quotedFeeCurrency: row.currency }).where(eq(requirementRequests.id, row.requirementId));
  await audit({
    action: "quote.accepted",
    entityType: "employer_quote",
    entityId: row.id,
    organizationId: row.organizationId,
    actorUserId: who.via === "portal" ? who.userId : null,
    actorType: who.via === "portal" ? "user" : "anonymous",
    metadata: { code: row.code, via: who.via, name: person.name, totalMinor: row.totalMinor, currency: row.currency, requirementQuoteUpdated: true },
    tx,
  });
  await tellStaff(tx, row, "accepted", null);
}

async function markDeclined(tx: DbOrTx, row: QuoteRow, reason: string, who: Responder, now: Date): Promise<void> {
  await tx.update(employerQuotes).set({ status: "declined", declinedAt: now, declineReason: reason, acceptCodeHash: null, acceptCodeExpiresAt: null }).where(eq(employerQuotes.id, row.id));
  await audit({ action: "quote.declined", entityType: "employer_quote", entityId: row.id, organizationId: row.organizationId, actorUserId: who.via === "portal" ? who.userId : null, actorType: who.via === "portal" ? "user" : "anonymous", metadata: { code: row.code, via: who.via }, tx });
  await tellStaff(tx, row, "declined", reason);
}

/**
 * Step 2: the code. A wrong code counts a try (kept even though the answer fails); after quotes.code_tries wrong codes
 * the code stops working and a new one must be sent.
 */
export async function acceptViaLink(input: LinkAcceptInput, meta: RequestFacts, now: Date = new Date()): Promise<{ code: string }> {
  const claims = await linkGuards(input.token, meta, "answer");
  const config = await quoteConfig();
  const outcome = await guardAccepted(() =>
    db.transaction(async (tx) => {
      const row = await lockQuote(tx, claims.quoteId);
      const problem = linkProblem(row, claims, config.linkDays, now);
      if (problem || !row) throw linkError(problem ?? "invalid");
      const closed = answerProblem(row, now);
      if (closed) throw closed;
      if (!row.acceptCodeHash || !row.acceptCodeExpiresAt || row.acceptCodeExpiresAt.getTime() <= now.getTime()) return { kind: "no_code" as const };
      if (!safeEqual(codeHash(input.code, row.id), row.acceptCodeHash)) {
        const tries = row.acceptCodeTries + 1;
        const spent = tries >= config.codeTries;
        await tx
          .update(employerQuotes)
          .set(spent ? { acceptCodeTries: tries, acceptCodeHash: null, acceptCodeExpiresAt: null } : { acceptCodeTries: tries })
          .where(eq(employerQuotes.id, row.id));
        return { kind: "wrong" as const, left: Math.max(0, config.codeTries - tries) };
      }
      if (!row.recipientEmail) throw new ActionError("This quote has no email. Please message Venkat Sai Global.", { code: "no_email" });
      await markAccepted(tx, row, { name: input.name, designation: input.designation, email: row.recipientEmail }, { via: "link", ipHash: meta.ipHash }, now);
      return { kind: "accepted" as const, code: row.code };
    }),
  );
  if (outcome.kind === "no_code") throw new ActionError("This code has expired or was used up. Ask for a new code.", { code: "code_expired", fieldErrors: { code: ["Ask for a new code"] } });
  if (outcome.kind === "wrong") {
    throw new ActionError(outcome.left ? `That code is not right. ${outcome.left} ${outcome.left === 1 ? "try" : "tries"} left.` : "That code is not right. Ask for a new code.", { code: "wrong_code", fieldErrors: { code: ["The code is not right"] } });
  }
  return { code: outcome.code };
}

async function guardAccepted<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isUniqueViolation(error, "employer_quotes_one_accepted_uq")) throw ALREADY_ACCEPTED();
    throw error;
  }
}

/** Decline on the link (a reason, no code: it changes nothing but the answer). */
export async function declineViaLink(input: LinkDeclineInput, meta: RequestFacts, now: Date = new Date()): Promise<{ code: string }> {
  const claims = await linkGuards(input.token, meta, "answer");
  const { linkDays } = await quoteConfig();
  return db.transaction(async (tx) => {
    const row = await lockQuote(tx, claims.quoteId);
    const problem = linkProblem(row, claims, linkDays, now);
    if (problem || !row) throw linkError(problem ?? "invalid");
    const closed = answerProblem(row, now);
    if (closed) throw closed;
    await markDeclined(tx, row, input.reason, { via: "link", ipHash: meta.ipHash }, now);
    return { code: row.code };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Employer Portal
// ---------------------------------------------------------------------------------------------------------------------

async function portalGuards(ctx: OrgContext<"employer">): Promise<void> {
  if (await featureOff(...QUOTE_PORTAL_FEATURES)) throw SWITCHED_OFF();
  if (!orgCan(ctx, "employer.billing.manage")) throw new ActionError("Only members who manage billing can answer quotes.", { code: "forbidden" });
  if (await limited(`quote-portal:${ctx.user.id}`, LIMITS.answerPerQuote)) throw TOO_MANY();
}

async function lockOrgQuote(tx: DbOrTx, ctx: OrgContext<"employer">, quoteId: string): Promise<QuoteRow> {
  const row = await lockQuote(tx, quoteId);
  if (!row || row.organizationId !== ctx.organization.id || row.status === "draft") throw notFoundError("This quote could not be found.");
  return row;
}

export async function acceptViaPortal(ctx: OrgContext<"employer">, input: PortalAcceptInput, now: Date = new Date()): Promise<{ code: string }> {
  await portalGuards(ctx);
  const email = ctx.user.email;
  if (!email) throw new ActionError("Add an email address to your account first (Account settings), then accept.", { code: "no_email" });
  return guardAccepted(() =>
    db.transaction(async (tx) => {
      const row = await lockOrgQuote(tx, ctx, input.id);
      const closed = answerProblem(row, now);
      if (closed) throw closed;
      await markAccepted(tx, row, { name: input.name, designation: input.designation, email }, { via: "portal", userId: ctx.user.id, email, organizationId: ctx.organization.id }, now);
      return { code: row.code };
    }),
  );
}

export async function declineViaPortal(ctx: OrgContext<"employer">, input: PortalDeclineInput, now: Date = new Date()): Promise<{ code: string }> {
  await portalGuards(ctx);
  return db.transaction(async (tx) => {
    const row = await lockOrgQuote(tx, ctx, input.id);
    const closed = answerProblem(row, now);
    if (closed) throw closed;
    await markDeclined(tx, row, input.reason, { via: "portal", userId: ctx.user.id, email: ctx.user.email ?? "", organizationId: ctx.organization.id }, now);
    return { code: row.code };
  });
}
