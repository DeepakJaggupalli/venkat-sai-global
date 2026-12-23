import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { BRAND } from "@/config/site";
import { db } from "@/db";
import { countries, jobCategories, jobs, organizations } from "@/db/schema";
import { absoluteUrl } from "@/lib/env";
import { formatSalaryRange } from "@/lib/format";
import { countryNames, toPosterCard, type PosterCard } from "@/components/public/requirements/data";
import { getPublishedEntries } from "@/modules/content/queries";
import { loadJobVisibilityFlags, publicJobConditions } from "@/modules/jobs/filters";
import { posterValidThrough } from "@/modules/recruitment-posters/job-posting";
import { getSetting, isFeatureEnabled } from "@/modules/settings";
import { loadCaptionLines } from "@/modules/social/captions";

import { feedText, stripHtml } from "./text";

/**
 * The open items of the job feed: published requirement posters still inside their JobPosting validity window (the
 * same rule as the poster's Google JobPosting) and publicly listed jobs (`publicJobConditions`, the one public rule).
 * Expired, private and draft items never appear. Salaries only when published, always with their currency, never
 * converted or added. Every description ends with the no-fee line and, when set in Social captions, the
 * registration line. No personal data.
 */

export type FeedItemKind = "requirement" | "job";

export type FeedItem = {
  /** Stable reference: VSG-REQ-<id prefix> for posters, the job code for jobs. */
  ref: string;
  kind: FeedItemKind;
  title: string;
  /** Trade(s) or job category; null when unknown. */
  trade: string | null;
  countryCode: string | null;
  countryName: string | null;
  city: string | null;
  /** Plain text, at most DESCRIPTION_MAX characters, ending with the no-fee and registration lines. */
  description: string;
  /** Absolute link to the public page where the candidate applies. */
  url: string;
  company: string;
  /** "full-time", "part-time", "contract"…: the job's employment type; posters are full-time unless they say part-time. */
  jobType: string;
  /** Salary text with its currency, only when published and job_feed.salary is on. */
  salary: string | null;
  postedAt: Date;
  /** Last day to apply (YYYY-MM-DD, UTC), when known. */
  closesAt: string | null;
};

export type FeedSources = { posters: boolean; jobs: boolean; salary: boolean; maxItems: number };

export const DESCRIPTION_MAX = 4000;
const POSTER_PAGE_SIZE = 100;

/** Which sources feed in right now (switches) and the item limit (setting). */
export async function loadFeedSources(): Promise<FeedSources> {
  const [posters, jobsOn, salary, maxItems] = await Promise.all([
    isFeatureEnabled("site.requirements"),
    isFeatureEnabled("site.job_board"),
    isFeatureEnabled("job_feed.salary"),
    getSetting("job_feed.max_items"),
  ]);
  return { posters, jobs: jobsOn, salary, maxItems };
}

/** Body text first (cut to fit), then the lines every item must carry. */
function withFooter(body: string[], footer: string[]): string {
  const tail = footer.join("\n");
  const room = Math.max(0, DESCRIPTION_MAX - tail.length - 2);
  let text = body.filter(Boolean).join("\n\n").trim();
  if (text.length > room) text = `${text.slice(0, Math.max(0, room - 1)).trimEnd()}…`;
  return text ? `${text}\n\n${tail}` : tail;
}

let currencyCodes: Set<string> | null = null;

/** True when the salary text names its currency (a poster's currency field is optional: money never goes out without one). */
function namesCurrency(pay: string): boolean {
  if (!currencyCodes) {
    const supported = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
    currencyCodes = new Set(supported ? supported("currency") : []);
  }
  const codes = pay.match(/\b[A-Z]{3}\b/g) ?? [];
  return codes.some((code) => (currencyCodes!.size ? currencyCodes!.has(code) : true));
}

function posterItem(card: PosterCard, closesAt: string, footer: string[], salaryOn: boolean): FeedItem {
  const pays = salaryOn ? card.trades.filter((t) => t.pay && namesCurrency(t.pay)) : [];
  const shown = new Set(pays);
  const tradeLines = card.trades.map((t) => `- ${t.trade}${shown.has(t) ? `: ${t.pay}` : ""}`).join("\n");
  const salary = !pays.length ? null : pays.length === 1 && card.trades.length === 1 ? pays[0]!.pay : pays.map((t) => `${t.trade}: ${t.pay}`).join("; ");
  return {
    ref: `VSG-REQ-${card.id.slice(0, 8).toUpperCase()}`,
    kind: "requirement",
    title: feedText(card.title),
    trade: card.trades.length ? card.trades.map((t) => t.trade).join(", ") : null,
    countryCode: card.countryCode,
    countryName: card.countryName,
    city: null,
    description: withFooter(
      [
        feedText(card.description ?? card.summary ?? ""),
        tradeLines ? `Trades:\n${tradeLines}` : "",
        card.benefits.length ? `Benefits: ${card.benefits.join(", ")}` : "",
      ],
      footer,
    ),
    url: absoluteUrl(card.href),
    company: card.companyName ?? BRAND.name,
    jobType: /\bpart[\s-]?time\b/i.test(`${card.title} ${card.summary ?? ""} ${card.description ?? ""}`) ? "part-time" : "full-time",
    salary,
    postedAt: card.publishedAt,
    closesAt: closesAt.slice(0, 10),
  };
}

async function loadPosterItems(footer: string[], sources: FeedSources, now: Date): Promise<FeedItem[]> {
  const names = await countryNames();
  const out: FeedItem[] = [];
  const maxPages = Math.ceil(sources.maxItems / POSTER_PAGE_SIZE) + 1;
  for (let page = 1; page <= maxPages && out.length < sources.maxItems; page++) {
    // Errors propagate (no fallback) so the cache never keeps a feed that silently lost its posters.
    const result = await getPublishedEntries("requirement_posts", { page, pageSize: POSTER_PAGE_SIZE });
    for (const entry of result.items) {
      const card = toPosterCard(entry, result.assets, names);
      const closesAt = posterValidThrough(card, now);
      if (closesAt) out.push(posterItem(card, closesAt, footer, sources.salary));
    }
    if (page >= result.pageCount) break;
  }
  return out;
}

const earliest = (a: Date | null, b: Date | null): Date | null => (a && b ? (a < b ? a : b) : (a ?? b));

async function loadJobItems(footer: string[], sources: FeedSources, now: Date): Promise<FeedItem[]> {
  const rows = await db
    .select({
      code: jobs.code,
      slug: jobs.slug,
      title: jobs.title,
      summary: jobs.summary,
      descriptionHtml: jobs.descriptionHtml,
      employmentType: jobs.employmentType,
      organizationId: jobs.organizationId,
      isConfidential: jobs.isConfidential,
      orgName: organizations.name,
      categoryName: jobCategories.name,
      countryCode: jobs.countryCode,
      countryName: countries.name,
      city: jobs.city,
      salaryMinMinor: jobs.salaryMinMinor,
      salaryMaxMinor: jobs.salaryMaxMinor,
      salaryCurrency: jobs.salaryCurrency,
      salaryPeriod: jobs.salaryPeriod,
      salaryVisible: jobs.salaryVisible,
      publishedAt: jobs.publishedAt,
      applicationDeadline: jobs.applicationDeadline,
      expiresAt: jobs.expiresAt,
      agentName: jobs.recruitingAgentName,
      agentCertificate: jobs.recruitingAgentCertificateNumber,
      agentValidUntil: jobs.recruitingAgentCertificateValidUntil,
      agentVerifiedAt: jobs.recruitingAgentVerifiedAt,
    })
    .from(jobs)
    .leftJoin(organizations, eq(organizations.id, jobs.organizationId))
    .leftJoin(jobCategories, eq(jobCategories.id, jobs.jobCategoryId))
    .leftJoin(countries, eq(countries.code, jobs.countryCode))
    .where(and(...publicJobConditions(await loadJobVisibilityFlags())))
    .orderBy(desc(jobs.publishedAt), desc(jobs.id))
    .limit(sources.maxItems);
  const today = now.toISOString().slice(0, 10);
  return rows.map((row) => {
    // Regulatory rule 2: the recruiting agent's name and certificate, only while verified and in date (as on the job page).
    const agentValid = row.agentVerifiedAt && row.agentName && row.agentCertificate && (!row.agentValidUntil || row.agentValidUntil >= today);
    const salary =
      sources.salary && row.salaryVisible ? formatSalaryRange(row.salaryMinMinor, row.salaryMaxMinor, row.salaryCurrency, row.salaryPeriod) : null;
    const closes = earliest(row.applicationDeadline, row.expiresAt);
    return {
      ref: row.code,
      kind: "job" as const,
      title: feedText(row.title),
      trade: row.categoryName,
      countryCode: row.countryCode,
      countryName: row.countryName,
      city: row.city?.trim() || null,
      description: withFooter(
        [stripHtml(row.descriptionHtml ?? "") || feedText(row.summary ?? ""), agentValid ? `Recruiting agent: ${row.agentName}, eMigrate registration certificate number ${row.agentCertificate}` : ""],
        footer,
      ),
      url: absoluteUrl(`/jobs/${row.slug}`),
      company: !row.isConfidential && row.organizationId && row.orgName ? row.orgName : BRAND.name,
      jobType: row.employmentType.replace(/_/g, "-"),
      salary,
      postedAt: row.publishedAt ?? now,
      closesAt: closes ? closes.toISOString().slice(0, 10) : null,
    };
  });
}

/** Open published posters and jobs, newest first, at most `job_feed.max_items`. */
export async function loadFeedItems(sources?: FeedSources): Promise<FeedItem[]> {
  const opts = sources ?? (await loadFeedSources());
  const now = new Date();
  const lines = await loadCaptionLines();
  const footer = [lines.noFeeLine.trim(), lines.registrationLine.trim()].filter(Boolean);
  const [posterItems, jobItems] = await Promise.all([
    opts.posters ? loadPosterItems(footer, opts, now) : Promise.resolve([]),
    opts.jobs ? loadJobItems(footer, opts, now) : Promise.resolve([]),
  ]);
  return [...posterItems, ...jobItems].sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime()).slice(0, opts.maxItems);
}
