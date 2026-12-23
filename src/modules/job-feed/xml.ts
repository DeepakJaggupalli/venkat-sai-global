import type { FeedItem } from "./items";
import { feedText } from "./text";

/**
 * The job feed as XML (pure): the common `<source><job>…</job></source>` layout that free job sites such as Jooble,
 * Careerjet, Talent.com and Adzuna read. Text goes in CDATA (a "]]>" inside is split across two sections), dates
 * are ISO 8601. A site copy tags each apply link with utm_source=<site>&utm_medium=job_feed.
 */

export type FeedXmlOptions = { siteName: string; siteUrl: string; builtAt: Date; utmSource?: string | null };

function cdata(value: string): string {
  return `<![CDATA[${feedText(value).replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}

const escapeXml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function tag(name: string, value: string | null | undefined, plain = false): string {
  if (!value?.trim()) return "";
  return `    <${name}>${plain ? escapeXml(value) : cdata(value)}</${name}>\n`;
}

function applyUrl(url: string, utmSource: string | null | undefined): string {
  if (!utmSource) return url;
  const link = new URL(url);
  link.searchParams.set("utm_source", utmSource);
  link.searchParams.set("utm_medium", "job_feed");
  return link.toString();
}

function jobXml(item: FeedItem, utmSource: string | null | undefined): string {
  return (
    "  <job>\n" +
    tag("title", item.title) +
    tag("date", item.postedAt.toISOString(), true) +
    tag("referencenumber", item.ref) +
    tag("url", applyUrl(item.url, utmSource)) +
    tag("company", item.company) +
    tag("city", item.city) +
    tag("country", item.countryName ?? item.countryCode) +
    tag("description", item.description) +
    tag("salary", item.salary) +
    tag("jobtype", item.jobType) +
    tag("category", item.trade) +
    tag("expirationdate", item.closesAt, true) +
    "  </job>\n"
  );
}

export function renderFeedXml(items: readonly FeedItem[], opts: FeedXmlOptions): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    "<source>\n" +
    `  <publisher>${cdata(opts.siteName)}</publisher>\n` +
    `  <publisherurl>${cdata(opts.siteUrl)}</publisherurl>\n` +
    `  <lastBuildDate>${opts.builtAt.toISOString()}</lastBuildDate>\n` +
    items.map((item) => jobXml(item, opts.utmSource)).join("") +
    "</source>\n"
  );
}
