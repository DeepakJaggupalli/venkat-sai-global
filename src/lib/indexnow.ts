import "server-only";

import { createHmac } from "node:crypto";

import { absoluteUrl, env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * IndexNow (Bing, Yandex, Seznam, Naver...): tells search engines a page changed, so new requirements and jobs show up
 * in their results within minutes instead of days. Google does not use IndexNow (it reads the sitemap).
 * The key is INDEXNOW_KEY when set, otherwise derived from SESSION_SECRET (stable, no setup needed); it is served at
 * /indexnow-key.txt and named as keyLocation in every submission. Only the production site submits.
 */

const ENDPOINT = "https://api.indexnow.org/indexnow";

export function indexNowKey(): string {
  const configured = process.env.INDEXNOW_KEY?.trim();
  if (configured && /^[a-zA-Z0-9-]{8,128}$/.test(configured)) return configured;
  return createHmac("sha256", env().SESSION_SECRET).update("indexnow-key-v1").digest("hex").slice(0, 32);
}

export function indexNowEnabled(): boolean {
  return process.env.VERCEL_ENV === "production" && absoluteUrl("/").startsWith("https://");
}

/** Submit changed public paths (or absolute URLs on this site). Never throws; does nothing outside production. */
export async function submitToIndexNow(pathsOrUrls: readonly string[]): Promise<{ submitted: number }> {
  if (!indexNowEnabled() || !pathsOrUrls.length) return { submitted: 0 };
  const { featureOn } = await import("@/modules/settings/feature-gate");
  if (!(await featureOn("seo.indexnow"))) return { submitted: 0 };
  const site = new URL(absoluteUrl("/"));
  const urlList = [...new Set(pathsOrUrls.map((p) => (p.startsWith("http") ? p : absoluteUrl(p))))].filter((u) => new URL(u).host === site.host).slice(0, 10_000);
  if (!urlList.length) return { submitted: 0 };
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: site.host, key: indexNowKey(), keyLocation: absoluteUrl("/indexnow-key.txt"), urlList }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok && res.status !== 202) logger.warn("indexnow: submission refused", { status: res.status });
    return { submitted: res.ok || res.status === 202 ? urlList.length : 0 };
  } catch (error) {
    logger.warn("indexnow: submission failed", { error });
    return { submitted: 0 };
  }
}
