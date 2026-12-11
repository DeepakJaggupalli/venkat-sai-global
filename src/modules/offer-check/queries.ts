import "server-only";

import { and, count, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { supportTickets } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { OPEN_TICKET_STATUSES } from "@/modules/operations/constants";

import { getPublicRates, offerCheckKeepDays } from "./rates";
import { GULF_CURRENCIES, isRateOld } from "./rules";
import type { GulfCurrency } from "./types";

/** Command Centre reads of the offer letter checker: the settings need settings.view, the open count support.view. */

export type OfferRateRow = { currency: GulfCurrency; rateE4: number | null; setAt: string | null; old: boolean };

export type OfferCheckAdminView = { rates: OfferRateRow[]; keepDays: number };

export async function offerCheckAdminView(ctx: StaffContext, now: Date = new Date()): Promise<OfferCheckAdminView> {
  if (!staffCan(ctx, "settings.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [rates, keepDays] = await Promise.all([getPublicRates(), offerCheckKeepDays()]);
  const byCurrency = new Map(rates.map((r) => [r.currency, r]));
  return {
    rates: GULF_CURRENCIES.map((currency) => {
      const rate = byCurrency.get(currency);
      return rate ? { currency, rateE4: rate.rateE4, setAt: rate.setAt, old: isRateOld(rate.setAt, now) } : { currency, rateE4: null, setAt: null, old: false };
    }),
    keepDays,
  };
}

/** Offer checks on the support desk that are not resolved or closed; null without support.view. */
export async function countOpenOfferChecks(ctx: StaffContext): Promise<number | null> {
  if (!staffCan(ctx, "support.view")) return null;
  const [row] = await db
    .select({ n: count() })
    .from(supportTickets)
    .where(and(eq(supportTickets.category, "offer_check"), inArray(supportTickets.status, [...OPEN_TICKET_STATUSES])));
  return Number(row?.n ?? 0);
}
