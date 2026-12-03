/**
 * Client-safe types for the search landing pages (/jobs-abroad, /trade-jobs, /overseas-jobs-visakhapatnam).
 *
 * Content rules (checked in review): plain English for workers and their families; no salary figures, no promises of
 * a job or visa, no "best / No. 1" claims, no statistics, no client or partner names, no licence numbers, no offices
 * abroad. Every legal or process statement about a country carries a source from an official or clearly reputable
 * site, and `reviewedOn` records when the sources were checked. Venkat Sai never charges candidates a placement fee.
 */

export type Source = { label: string; url: string };

/** A short fact shown in the "Key facts" box (e.g. Currency: UAE dirham (AED)). */
export type Fact = { label: string; value: string; source?: Source };

export type FaqItem = { question: string; answer: string; source?: Source };

export type ContentSection = {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  sources?: Source[];
};

type PageSeo = {
  slug: string;
  /** Page title without the brand (the layout adds " | Venkat Sai Global"). At most 50 characters. */
  title: string;
  /** Search result snippet, at most 158 characters. */
  metaDescription: string;
  h1: string;
  /** 1 to 3 short paragraphs at the top of the page. */
  intro: string[];
  sections: ContentSection[];
  faqs: FaqItem[];
  /** YYYY-MM-DD: when the sources were last checked. */
  reviewedOn: string;
};

export type CountryContent = PageSeo & {
  kind: "country";
  /** ISO 3166-1 alpha-2, e.g. "AE". */
  countryCode: string;
  /** Short name used in sentences, e.g. "UAE". */
  name: string;
  /** e.g. "United Arab Emirates". */
  fullName: string;
  /** True when Indian ECR passport holders need emigration clearance (eMigrate) for this country. */
  ecr: boolean;
  keyFacts: Fact[];
  officialLinks: Source[];
  /** Slugs from the trades registry (src/modules/seo-landing/content/trades). */
  commonTradeSlugs: string[];
  /** Slugs from the cities registry, if any. */
  citySlugs?: string[];
};

export type CityContent = PageSeo & {
  kind: "city";
  /** Country slug from the countries registry, e.g. "uae". */
  countrySlug: string;
  name: string;
  officialLinks: Source[];
};

export type TradeContent = PageSeo & {
  kind: "trade";
  /** Singular trade name, e.g. "Welder". */
  name: string;
  /** Plural for sentences, e.g. "welders". */
  plural: string;
  /** job_categories slugs whose jobs belong on this page (see src/server/seed/job-categories.ts). */
  categorySlugs: string[];
  /** Lower-case words matched against requirement poster trade lines, e.g. ["welder", "welding"]. */
  posterKeywords: string[];
  /** Tests and certificates employers abroad commonly ask for, with sources. */
  commonTests?: Fact[];
  /** True only when Venkat Sai's own trade test centre tests this trade (from the site's own content). */
  testedAtVenkatSai: boolean;
};

export type LocalContent = PageSeo & {
  kind: "local";
  /** Areas named in the copy (only where the site's own content supports it). */
  areas: string[];
};
