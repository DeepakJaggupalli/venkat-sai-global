import type { GulfCurrency } from "@/modules/offer-check/types";
import type { Source } from "@/modules/seo-landing/types";

/**
 * Country-specific facts of the practical guide on each Gulf country page (client-safe, static). Content rule: a
 * country rule (official weekend, summer midday break) is listed only with the official government page it was
 * checked on; a rule without such a page is `null` and the guide tells the worker to ask the employer and read the
 * contract instead. No salaries, no statistics, no promises. Currencies are the offer checker's Gulf currency codes.
 */

export const COUNTRY_GUIDES_REVIEWED_ON = "2026-12-17";

export const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** "HH:MM", 24-hour clock, local time of the country. */
export type ClockTime = `${number}:${number}`;
export type MonthDay = { month: number; day: number };

export type CountryGuideFacts = {
  /** Official weekend of government offices, with the official page that states it. */
  weekend: { days: readonly Weekday[]; source: Source } | null;
  currency: GulfCurrency;
  /** Summer midday break for outdoor work, announced by the labour ministry each year. */
  middayBreak: { from: ClockTime; until: ClockTime; start: MonthDay; end: MonthDay; source: Source } | null;
};

export const COUNTRY_GUIDE_FACTS = {
  uae: {
    weekend: {
      days: ["saturday", "sunday"],
      source: { label: "Working hours in the public sector (UAE Government portal)", url: "https://u.ae/en/information-and-services/jobs/Sector-of-employment/working-in-uae-government-sector/working-hours-in-the-public-sector" },
    },
    currency: "AED",
    middayBreak: {
      from: "12:30",
      until: "15:00",
      start: { month: 6, day: 15 },
      end: { month: 9, day: 15 },
      source: { label: "The Midday Break (Ministry of Human Resources and Emiratisation)", url: "https://www.mohre.gov.ae/en/guidance-and-awareness-portal-new/the-midday-break" },
    },
  },
  "saudi-arabia": { weekend: null, currency: "SAR", middayBreak: null },
  qatar: { weekend: null, currency: "QAR", middayBreak: null },
  kuwait: { weekend: null, currency: "KWD", middayBreak: null },
  oman: { weekend: null, currency: "OMR", middayBreak: null },
  bahrain: { weekend: null, currency: "BHD", middayBreak: null },
} as const satisfies Record<string, CountryGuideFacts>;

export type CountryGuideSlug = keyof typeof COUNTRY_GUIDE_FACTS;

/** The facts of a Gulf country page, or null for any other slug. */
export function countryGuideFacts(slug: string): CountryGuideFacts | null {
  return Object.hasOwn(COUNTRY_GUIDE_FACTS, slug) ? COUNTRY_GUIDE_FACTS[slug as CountryGuideSlug] : null;
}
