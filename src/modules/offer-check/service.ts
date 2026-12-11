import "server-only";

import { SETTINGS } from "@/config/settings";
import { db } from "@/db";
import { ActionError } from "@/lib/actions";
import { toMinorUnits } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logSecurityEvent } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { createOfferCheckTicket, purgeOldOfferCheckTickets } from "@/modules/operations/offer-check-tickets";
import { setSetting } from "@/modules/settings";
import { assertFeature } from "@/modules/settings/feature-gate";

import { getPublicRates, offerCheckKeepDays } from "./rates";
import { assessOffer, composeOfferCheckTicket, GULF_CURRENCIES, SEND_LIMITS } from "./rules";
import type { OfferRatesFormInput, SendOfferCheckInput } from "./schemas";
import type { GulfCurrency, SendOfferCheckResult } from "./types";

/**
 * Writes of the offer letter checker: "Send to our office" (public, switch site.offer_check, rate limited), the
 * exchange rates and keep period (settings.manage) and the daily retention. The worker's answers are assessed again
 * here: nothing the browser concluded is trusted.
 */

const DAY_MS = 86_400_000;
const GROUP = "Offer checker";

type Limit = { key: string; limit: number; windowSeconds: number };

/** Apply fixed-window limits in order; the first one exceeded refuses the request. */
async function enforce(limits: Limit[], ipHash: string | null): Promise<void> {
  for (const l of limits) {
    if ((await rateLimit(l.key, l.limit, l.windowSeconds)).allowed) continue;
    await logSecurityEvent({ type: "form_rate_limited", severity: "info", metadata: { form: "offer_check", ipHash } });
    throw new ActionError("You have sent several checks in a short time. Please wait a little, or call us.", { code: "rate_limited" });
  }
}

/**
 * Send the worker's answers to our office as a support ticket (category offer_check). Consent is required. Signed-in
 * workers are linked to their account, and a phone they type is the one we call (it replaces the account phone on the
 * ticket, which says a call was asked for); guests must give a valid phone.
 * Honeypot hits are dropped silently.
 */
export async function sendOfferCheckToOffice(input: SendOfferCheckInput, meta: { ipHash: string | null; user: SessionUser | null }): Promise<SendOfferCheckResult> {
  const user = meta.user;
  if (input.website?.trim()) {
    await logSecurityEvent({ type: "form_honeypot_triggered", severity: "info", metadata: { form: "offer_check" } });
    return { code: null, signedIn: Boolean(user) };
  }
  await assertFeature("site.offer_check");
  if (!input.consentToContact) {
    throw new ActionError("Agree that we may call or WhatsApp you about this offer.", { fieldErrors: { consentToContact: ["Agree that we may call or WhatsApp you about this offer"] } });
  }
  const phone = input.phone ?? user?.phone ?? null;
  if (!user && !phone) throw new ActionError("Enter your phone number so we can call you back.", { code: "phone_required", fieldErrors: { phone: ["Enter your phone number"] } });

  await enforce(
    [
      ...(meta.ipHash
        ? [
            { key: `offer-check:ip:${meta.ipHash}`, ...SEND_LIMITS.ip },
            { key: `offer-check:ip-day:${meta.ipHash}`, ...SEND_LIMITS.ipDay },
          ]
        : []),
      ...(user ? [{ key: `offer-check:user:${user.id}`, ...SEND_LIMITS.user }] : []),
      ...(phone ? [{ key: `offer-check:phone:${phone}`, ...SEND_LIMITS.phone }] : []),
    ],
    meta.ipHash,
  );

  const salary =
    input.salaryAmount !== undefined && input.salaryCurrency
      ? {
          amountMinor: toMinorUnits(input.salaryAmount, input.salaryCurrency),
          currency: input.salaryCurrency,
          rate: (await getPublicRates()).find((r) => r.currency === input.salaryCurrency) ?? null,
        }
      : null;
  const ticket = composeOfferCheckTicket({
    assessment: assessOffer(input.answers),
    locale: input.locale,
    contact: user ? (input.phone ? "accountPhone" : "account") : "phone",
    employerName: input.employerName,
    comment: input.comment,
    salary,
  });
  const requester = user
    ? { userId: user.id, name: user.displayName, email: user.email, phone }
    : { userId: null, name: input.name?.trim() || null, email: null, phone };

  const created = await db.transaction((tx) =>
    createOfferCheckTicket({ requester, subject: ticket.subject, message: ticket.message, priority: ticket.priority, locale: input.locale, ipHash: meta.ipHash }, tx),
  );
  return { code: created.code, signedIn: Boolean(user) };
}

function assertCanManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "settings.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/**
 * Save the exchange rates. A currency whose value changes gets a new "set on" time; an unchanged one keeps its
 * time; a blank one is removed (the converter then stops offering it). Returns the currencies that changed.
 */
export async function saveOfferCheckRates(ctx: StaffContext, input: OfferRatesFormInput, now: Date = new Date()): Promise<{ changed: GulfCurrency[] }> {
  assertCanManage(ctx);
  const current = new Map((await getPublicRates()).map((r) => [r.currency, r]));
  const next: Partial<Record<GulfCurrency, { rateE4: number; setAt: string }>> = {};
  const changed: GulfCurrency[] = [];
  for (const currency of GULF_CURRENCIES) {
    const rateE4 = input[currency];
    const before = current.get(currency);
    if (rateE4 !== null) next[currency] = { rateE4, setAt: before?.rateE4 === rateE4 ? before.setAt : now.toISOString() };
    if ((before?.rateE4 ?? null) !== rateE4) changed.push(currency);
  }
  if (!changed.length) return { changed };
  await setSetting("offer_check.exchange_rates", next, ctx.user.id);
  const rates = (map: Iterable<[GulfCurrency, { rateE4: number }]>) => Object.fromEntries([...map].map(([c, r]) => [c, r.rateE4]));
  await audit({
    action: "settings.updated",
    entityType: "platform_setting",
    entityId: "offer_check.exchange_rates",
    actorUserId: ctx.user.id,
    actorType: "staff",
    metadata: { group: GROUP, label: SETTINGS["offer_check.exchange_rates"].label, from: rates(current), to: rates(Object.entries(next) as [GulfCurrency, { rateE4: number }][]), changed },
  });
  return { changed };
}

/** Save how long closed offer checks keep the worker's contact details (30 to 730 days). */
export async function saveOfferCheckKeepDays(ctx: StaffContext, days: number): Promise<void> {
  assertCanManage(ctx);
  const before = await offerCheckKeepDays();
  if (before === days) return;
  await setSetting("offer_check.keep_days", days, ctx.user.id);
  await audit({
    action: "settings.updated",
    entityType: "platform_setting",
    entityId: "offer_check.keep_days",
    actorUserId: ctx.user.id,
    actorType: "staff",
    metadata: { group: GROUP, label: SETTINGS["offer_check.keep_days"].label, from: before, to: days },
  });
}

/** Daily retention (task offer_check.purge): resolved or closed checks older than offer_check.keep_days. */
export async function purgeClosedOfferChecks(now: Date = new Date()): Promise<{ keepDays: number; tickets: number }> {
  const keepDays = await offerCheckKeepDays();
  const result = await purgeOldOfferCheckTickets(new Date(now.getTime() - keepDays * DAY_MS));
  return { keepDays, ...result };
}
