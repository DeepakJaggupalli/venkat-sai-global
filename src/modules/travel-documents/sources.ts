/**
 * Official links of the travel checklist. Every legal statement in the worker-travel item texts carries one of these
 * (the sources reviewed for /before-you-fly, with the same reviewedOn date). Computed on the server and passed to
 * components as plain props, like help-lines.ts, so the landing content stays out of client bundles.
 */
import { BEFORE_YOU_FLY, BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";
import type { Source } from "@/modules/seo-landing/types";

import type { TravelItemKey } from "./rules";

/** "official": where the rule in the item text comes from; "renew": a helpful service link (no legal claim). */
export type TravelSourceLink = { kind: "official" | "renew"; source: Source };

/** Passport applications and renewals (a service link: the six-month validity is what employers usually ask). */
export const PASSPORT_SEVA: Source = { label: "Passport Seva (Ministry of External Affairs)", url: "https://www.passportindia.gov.in" };

const official = (source: Source): TravelSourceLink => ({ kind: "official", source });

export const TRAVEL_ITEM_SOURCES: Readonly<Partial<Record<TravelItemKey, readonly TravelSourceLink[]>>> = {
  passport_validity: [{ kind: "renew", source: PASSPORT_SEVA }],
  employment_visa: [official(BEFORE_YOU_FLY_SOURCES.emigrate)],
  emigration_clearance: [official(BEFORE_YOU_FLY_SOURCES.emigrate)],
  pre_departure_orientation: [official(BEFORE_YOU_FLY_SOURCES.pdot)],
  insurance: [official(BEFORE_YOU_FLY_SOURCES.pbby)],
};

/** Links of a checklist item (none for items staff added by hand). */
export function travelItemSources(key: string | null | undefined): readonly TravelSourceLink[] {
  return key ? (TRAVEL_ITEM_SOURCES[key as TravelItemKey] ?? []) : [];
}

/** The "Good to know before you fly" list: worker-travel `info.<key>` describes each link. */
export const TRAVEL_INFO_LINKS: readonly { key: "emigrate" | "pbby" | "pdot"; source: Source }[] = [
  { key: "emigrate", source: BEFORE_YOU_FLY_SOURCES.emigrate },
  { key: "pbby", source: BEFORE_YOU_FLY_SOURCES.pbby },
  { key: "pdot", source: BEFORE_YOU_FLY_SOURCES.pdot },
];

/** When the official sources were last checked (YYYY-MM-DD). */
export const TRAVEL_SOURCES_REVIEWED_ON: string = BEFORE_YOU_FLY.reviewedOn;
