/**
 * Every landing page's content (client-safe, static). Countries and cities live under /jobs-abroad/<slug>, a country
 * with a trade under /jobs-abroad/<country>/<trade>, trades under /trade-jobs/<slug>, and the local page at
 * /overseas-jobs-visakhapatnam. Content files are written and fact-checked separately (see types.ts for the rules).
 */
import { content as abuDhabi } from "./content/cities/abu-dhabi";
import { content as dammam } from "./content/cities/dammam";
import { content as doha } from "./content/cities/doha";
import { content as dubai } from "./content/cities/dubai";
import { content as jeddah } from "./content/cities/jeddah";
import { content as riyadh } from "./content/cities/riyadh";
import { content as sharjah } from "./content/cities/sharjah";
import { content as bahrain } from "./content/countries/bahrain";
import { content as kuwait } from "./content/countries/kuwait";
import { content as oman } from "./content/countries/oman";
import { content as qatar } from "./content/countries/qatar";
import { content as saudiArabia } from "./content/countries/saudi-arabia";
import { content as uae } from "./content/countries/uae";
import { content as local } from "./content/local";
import { content as carpenter } from "./content/trades/carpenter";
import { content as driver } from "./content/trades/driver";
import { content as electrician } from "./content/trades/electrician";
import { content as fabricator } from "./content/trades/fabricator";
import { content as generalHelper } from "./content/trades/general-helper";
import { content as heavyEquipmentOperator } from "./content/trades/heavy-equipment-operator";
import { content as hvacTechnician } from "./content/trades/hvac-technician";
import { content as mason } from "./content/trades/mason";
import { content as ndtTechnician } from "./content/trades/ndt-technician";
import { content as painterBlaster } from "./content/trades/painter-blaster";
import { content as pipeFitter } from "./content/trades/pipe-fitter";
import { content as plumber } from "./content/trades/plumber";
import { content as qaQcInspector } from "./content/trades/qa-qc-inspector";
import { content as rigger } from "./content/trades/rigger";
import { content as scaffolder } from "./content/trades/scaffolder";
import { content as steelFixer } from "./content/trades/steel-fixer";
import { content as structuralFitter } from "./content/trades/structural-fitter";
import { content as welder } from "./content/trades/welder";
import type { CityContent, CountryContent, LocalContent, TradeContent } from "./types";

export const JOBS_ABROAD_PATH = "/jobs-abroad";
export const TRADE_JOBS_PATH = "/trade-jobs";
export const LOCAL_PAGE_PATH = "/overseas-jobs-visakhapatnam";

/** Gulf first (the main market), then the rest, in the order shown on the hub page. */
export const COUNTRIES: readonly CountryContent[] = [uae, saudiArabia, qatar, kuwait, oman, bahrain];
export const CITIES: readonly CityContent[] = [dubai, abuDhabi, sharjah, riyadh, jeddah, dammam, doha];
export const TRADES: readonly TradeContent[] = [welder, pipeFitter, fabricator, structuralFitter, electrician, rigger, scaffolder, plumber, driver, generalHelper, carpenter, mason, steelFixer, painterBlaster, hvacTechnician, heavyEquipmentOperator, qaQcInspector, ndtTechnician];
export const LOCAL: LocalContent = local;

/** Gulf countries, used to pick the countries shown in the footer and on trade pages. */
export const GULF_SLUGS = new Set(["uae", "saudi-arabia", "qatar", "kuwait", "oman", "bahrain"]);

export function countryBySlug(slug: string): CountryContent | undefined {
  return COUNTRIES.find((c) => c.slug === slug);
}

export function countryByCode(code: string | null | undefined): CountryContent | undefined {
  if (!code) return undefined;
  return COUNTRIES.find((c) => c.countryCode === code.toUpperCase());
}

export function cityBySlug(slug: string): CityContent | undefined {
  return CITIES.find((c) => c.slug === slug);
}

export function tradeBySlug(slug: string): TradeContent | undefined {
  return TRADES.find((t) => t.slug === slug);
}

/** A /jobs-abroad/<slug> page: a country or a city (with its country). */
export function placeBySlug(slug: string): { country: CountryContent; city?: CityContent } | undefined {
  const country = countryBySlug(slug);
  if (country) return { country };
  const city = cityBySlug(slug);
  const parent = city ? countryBySlug(city.countrySlug) : undefined;
  return city && parent ? { country: parent, city } : undefined;
}

export function citiesOf(country: CountryContent): CityContent[] {
  return CITIES.filter((c) => c.countrySlug === country.slug);
}

export function tradesOf(country: CountryContent): TradeContent[] {
  const listed = country.commonTradeSlugs.map(tradeBySlug).filter((t): t is TradeContent => Boolean(t));
  return listed.length ? listed : TRADES.slice(0, 8);
}

export function countryPath(slug: string): string {
  return `${JOBS_ABROAD_PATH}/${slug}`;
}

export function comboPath(countrySlug: string, tradeSlug: string): string {
  return `${JOBS_ABROAD_PATH}/${countrySlug}/${tradeSlug}`;
}

export function tradePath(slug: string): string {
  return `${TRADE_JOBS_PATH}/${slug}`;
}

/**
 * True when one of the keywords starts a word in the text ("welder" matches "6G Welder", "pipe fitter" matches
 * "Pipe Fitter (IBR)"; "arc" does not match "search"). Case-insensitive.
 */
export function keywordMatches(text: string, keywords: readonly string[]): boolean {
  const haystack = text.toLowerCase();
  return keywords.some((k) => {
    const needle = k.trim().toLowerCase();
    if (!needle) return false;
    let from = 0;
    for (;;) {
      const at = haystack.indexOf(needle, from);
      if (at < 0) return false;
      if (at === 0 || !/[a-z0-9]/.test(haystack[at - 1]!)) return true;
      from = at + 1;
    }
  });
}

/** Trades whose poster keywords appear in these texts (requirement trade lines and title), at most 3. */
export function relatedTradesFor(texts: readonly string[]): TradeContent[] {
  const text = texts.join(" ");
  return TRADES.filter((t) => keywordMatches(text, t.posterKeywords)).slice(0, 3);
}
