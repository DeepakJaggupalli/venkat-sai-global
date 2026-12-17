import "server-only";

import { SETTINGS } from "@/config/settings";
import { absoluteUrl, env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import type { RequirementPostData } from "@/modules/content/collections";
import { getPublishedEntriesByIds } from "@/modules/content/queries";
import type { StaffContext } from "@/modules/identity/authz";
import { POSTER_COLLECTION } from "@/modules/recruitment-posters/service";
import { getSettings } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { getShareKitPoster, listShareSites, shareKitGoPath } from "@/modules/share-kit/service";
import { loadSocialSourceDetails } from "@/modules/social/sources";

import { fitText, JOB_CARD_TITLE_MAX, shortWebAddress } from "./layout";

/**
 * Job cards: the facts of one live requirement poster for a designed social picture (content.view). Everything comes
 * from the published poster and the share kit (no copies): title, country, trades with pay exactly as written, the
 * apply-by date of the published version, the no-fee and registration lines, and the QR target. No candidate data.
 */

export type JobCardTrade = { trade: string; pay: string | null };

export type JobCardQrChoice = { key: string; label: string };

export type JobCardData = {
  posterId: string;
  slug: string;
  title: string;
  /** "Jobs in Saudi Arabia" or "Jobs abroad". */
  eyebrow: string;
  trades: JobCardTrade[];
  /** More trades than job_cards.max_trades: "and more on our website". */
  moreTrades: boolean;
  /** "20 Dec 2026"; null when not set or already passed. */
  applyBy: string | null;
  /** The poster has an apply-by date that has passed (it is left off the card). */
  applyByPassed: boolean;
  /** Always present: a blank setting falls back to the default sentence. */
  noFeeLine: string;
  registrationLine: string | null;
  footerLine: string;
  /** The requirement page's short web address, drawn while there is no QR code. */
  webAddress: string;
  /** null while social.job_cards_qr is off. */
  qr: { key: string; url: string; address: string; label: string } | null;
};

const PAGE_CHOICE: JobCardQrChoice = { key: "", label: "Requirement page" };

/** India (office) calendar day as YYYY-MM-DD. */
function officeDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: env().DEFAULT_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function clampMaxTrades(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(12, Math.max(1, Math.trunc(value))) : SETTINGS["job_cards.max_trades"].default;
}

/** Apply-by date of the published version (never a draft), as YYYY-MM-DD, or null. */
async function publishedApplyBy(posterId: string): Promise<string | null> {
  const [entry] = await getPublishedEntriesByIds([posterId]);
  if (!entry || entry.collection !== POSTER_COLLECTION) return null;
  const value = (entry.data as Partial<RequirementPostData>).applyBy;
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

/** Trade lines with pay as written; the poster's own trade names when the item details are not available. */
async function cardTrades(posterId: string, fallback: string[]): Promise<JobCardTrade[]> {
  try {
    const details = await loadSocialSourceDetails({ type: "requirement_post", id: posterId });
    if (details?.trades.length) return details.trades.map((t) => ({ trade: t.trade, pay: t.salary?.trim() || null }));
  } catch (error) {
    logger.warn("Job cards: poster details not available, using the trade names", { error });
  }
  return fallback.map((trade) => ({ trade, pay: null }));
}

/** QR choices: the requirement page, then each share kit site that is on (only while share kit links are on). */
export async function listJobCardQrChoices(): Promise<JobCardQrChoice[]> {
  if (!(await featureOn("social.job_cards_qr"))) return [];
  if (!(await featureOn("social.share_kit_links"))) return [PAGE_CHOICE];
  const sites = (await listShareSites()).filter((s) => s.enabled);
  return [PAGE_CHOICE, ...sites.map((s) => ({ key: s.key, label: s.name }))];
}

/**
 * The card of a live requirement poster (content.view), or null when the poster is not live. `qr` = a share kit site
 * key; an unknown site, a site that is off or tracking links that are off fall back to the requirement page.
 */
export async function getJobCardData(ctx: StaffContext, posterId: string, opts: { qr?: string | null; now?: Date } = {}): Promise<JobCardData | null> {
  const poster = await getShareKitPoster(ctx, posterId);
  if (!poster) return null;
  const [settings, applyByDay, trades, choices] = await Promise.all([
    getSettings(["job_cards.max_trades", "job_cards.footer_line", "social.no_fee_line", "social.registration_line"]),
    publishedApplyBy(poster.id),
    cardTrades(poster.id, poster.trades),
    listJobCardQrChoices(),
  ]);

  const maxTrades = clampMaxTrades(settings["job_cards.max_trades"]);
  const applyByPassed = applyByDay !== null && applyByDay < officeDay(opts.now ?? new Date());
  // A date-only value: its calendar day, never shifted by a time zone.
  const applyBy = applyByDay && !applyByPassed ? formatDate(`${applyByDay}T00:00:00Z`, { timeZone: "UTC" }) : null;

  let qr: JobCardData["qr"] = null;
  if (choices.length) {
    const site = opts.qr ? choices.find((c) => c.key && c.key === opts.qr) : undefined;
    const url = absoluteUrl(site ? shareKitGoPath(site.key, poster.slug) : poster.publicPath);
    qr = { key: site?.key ?? "", url, address: shortWebAddress(url), label: (site ?? PAGE_CHOICE).label };
  }

  return {
    posterId: poster.id,
    slug: poster.slug,
    title: fitText(poster.title, JOB_CARD_TITLE_MAX),
    eyebrow: poster.countryName ? `Jobs in ${poster.countryName}` : "Jobs abroad",
    trades: trades.slice(0, maxTrades),
    moreTrades: trades.length > maxTrades,
    applyBy,
    applyByPassed,
    noFeeLine: settings["social.no_fee_line"]?.trim() || SETTINGS["social.no_fee_line"].default,
    registrationLine: settings["social.registration_line"]?.trim() || null,
    footerLine: settings["job_cards.footer_line"]?.trim() || new URL(absoluteUrl("/")).host,
    webAddress: shortWebAddress(absoluteUrl(poster.publicPath)),
    qr,
  };
}
