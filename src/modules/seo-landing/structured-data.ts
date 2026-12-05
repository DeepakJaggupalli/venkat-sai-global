/** schema.org builders for the landing pages (client-safe, pure). */
import { BRAND } from "@/config/site";

import type { FaqItem } from "./types";

type JsonLd = Record<string, unknown>;

export function breadcrumbJsonLd(items: { name: string; url: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: item.url })),
  };
}

/** Strips tags from an answer (answers are plain text already; this guards against stray markup). */
function plain(text: string): string {
  return text.replace(/<[^>]*>/g, "").trim();
}

export function faqJsonLd(faqs: readonly FaqItem[]): JsonLd | null {
  if (!faqs.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: plain(f.question), acceptedAnswer: { "@type": "Answer", text: plain(f.answer) } })),
  };
}

/** The live openings shown on a page, as a list of their detail page URLs (each detail page has its JobPosting). */
export function openingsJsonLd(name: string, urls: string[]): JsonLd | null {
  if (!urls.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    itemListElement: urls.slice(0, 50).map((url, i) => ({ "@type": "ListItem", position: i + 1, url })),
  };
}

/** `inLanguage` is the page language (a BCP 47 code such as "te"); English unless given. */
export function webPageJsonLd(input: { name: string; description: string; url: string; reviewedOn?: string; about?: string; inLanguage?: string }): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: input.name,
    description: input.description,
    url: input.url,
    inLanguage: input.inLanguage ?? "en",
    ...(input.reviewedOn ? { lastReviewed: input.reviewedOn } : {}),
    ...(input.about ? { about: { "@type": "Place", name: input.about } } : {}),
    publisher: { "@type": "Organization", name: BRAND.legalEntity, alternateName: BRAND.name },
  };
}
