/**
 * Pure rules of the urgent help queue (no database, no server imports): alert throttling, the reminder delay,
 * phone parsing for workers abroad, country ordering, list urgency and the worker-facing status.
 */
import { isSupportedCountry, type CountryCode } from "libphonenumber-js/min";

import type { HelpRequestKind, HelpRequestStatus } from "@/db/schema/help-requests";
import { normalizePhone } from "@/lib/validation";
import { COUNTRIES } from "@/modules/seo-landing/registry";

/** A worker pressing again re-alerts staff at most this often, unless the problem changed. */
export const REALERT_AFTER_MS = 10 * 60_000;

export const DEFAULT_REMIND_MINUTES = 30;
const REMIND_MIN = 5;
const REMIND_MAX = 720;

const E164 = /^\+[1-9]\d{6,14}$/;

export function shouldRealert(input: { lastAlertedAt: Date; now: Date; kindChanged: boolean }): boolean {
  return input.kindChanged || input.now.getTime() - input.lastAlertedAt.getTime() >= REALERT_AFTER_MS;
}

/** Settings value of help_requests.remind_after_minutes: a whole number of minutes from 5 to 720 (30 when unusable). */
export function remindAfterMinutes(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(n)) return DEFAULT_REMIND_MINUTES;
  return Math.min(REMIND_MAX, Math.max(REMIND_MIN, Math.round(n)));
}

/**
 * A number typed by a worker abroad, as E.164, or null. A local number ("050 123 4567") is read in the country the
 * worker is in (their choice, else the CV country); a number that does not fit there is tried as an Indian number.
 */
export function parseWorkerPhone(raw: string | null | undefined, region?: string | null): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const regions: CountryCode[] = [];
  const upper = region?.trim().toUpperCase();
  if (upper && isSupportedCountry(upper)) regions.push(upper);
  if (!regions.includes("IN")) regions.push("IN");
  for (const r of regions) {
    const parsed = normalizePhone(value, r);
    if (parsed && E164.test(parsed)) return parsed;
  }
  return null;
}

/** Last 4 digits of a stored number, the only part a worker-facing page shows. */
export function phoneLast4(phone: string | null | undefined): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  return digits.length >= 4 ? digits.slice(-4) : null;
}

/** Gulf countries (registry order) first, then every other option unchanged; no duplicates. */
export function orderCountryOptions<T extends { value: string }>(options: readonly T[]): T[] {
  const gulf = COUNTRIES.map((c) => c.countryCode);
  const byCode = new Map(options.map((o) => [o.value, o]));
  const first = gulf.map((code) => byCode.get(code)).filter((o): o is T => o !== undefined);
  const taken = new Set(first.map((o) => o.value));
  const seen = new Set<string>();
  const rest = options.filter((o) => {
    if (taken.has(o.value) || seen.has(o.value)) return false;
    seen.add(o.value);
    return true;
  });
  return [...first, ...rest];
}

/** "5 minutes ago" / "2 hours ago" / "yesterday" in the worker's language. */
export function sentAgo(date: Date, now: Date, locale: string): string {
  const minutes = Math.max(1, Math.round((now.getTime() - date.getTime()) / 60_000));
  let format: Intl.RelativeTimeFormat;
  try {
    format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  } catch {
    format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  }
  if (minutes < 60) return format.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return format.format(-hours, "hour");
  return format.format(-Math.round(hours / 24), "day");
}

export type WorkerStatusKey = "waiting" | "working" | "closed";

/** What a worker may know about their request: waiting, someone is working on it, or closed. */
export function workerStatusKey(status: HelpRequestStatus): WorkerStatusKey {
  return status === "open" ? "waiting" : status === "in_progress" ? "working" : "closed";
}

/** List order inside a status (lower first): danger to life and health before money and conditions. */
export const KIND_URGENCY: Record<HelpRequestKind, number> = {
  unsafe: 0,
  health: 1,
  lost_contact: 2,
  passport: 3,
  salary: 4,
  conditions: 5,
  other: 6,
};
