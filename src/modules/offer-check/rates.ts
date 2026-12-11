import "server-only";

import { getSetting } from "@/modules/settings";

import { OFFER_KEEP_DAYS, usableRates } from "./rules";
import type { PublicRate } from "./types";

/**
 * Settings reads of the offer letter checker. Rates are typed by the owner on /admin/offer-check and never fetched
 * or invented: an empty list hides the take-home converter.
 */

/** The usable exchange rates (invalid entries dropped), in AED..BHD order. */
export async function getPublicRates(): Promise<PublicRate[]> {
  return usableRates(await getSetting("offer_check.exchange_rates"));
}

/** offer_check.keep_days, or the default when the stored value is outside 30 to 730. */
export async function offerCheckKeepDays(): Promise<number> {
  const value = Number(await getSetting("offer_check.keep_days"));
  return Number.isInteger(value) && value >= OFFER_KEEP_DAYS.min && value <= OFFER_KEEP_DAYS.max ? value : OFFER_KEEP_DAYS.default;
}
