import "server-only";

import { inArray } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";

import { db } from "@/db";
import { announcements, type NoticeKind } from "@/db/schema";
import { isPublicLocale } from "@/i18n/config";
import { getPublicLocale } from "@/i18n/server";
import { logger } from "@/lib/logger";
import { getActiveAnnouncements } from "@/modules/content/queries";
import type { ActiveAnnouncement } from "@/modules/content/types";
import { getSetting, isFeatureEnabled } from "@/modules/settings";

import { localizeNotice, noticeLocale, noticeWording, type NoticeText } from "./localize";

/** A current notice on a portal home, worded for the reader. Plain text (render escaped). */
export type PortalNotice = {
  id: string;
  kind: NoticeKind;
  title: NoticeText;
  body: NoticeText | null;
  linkUrl: string | null;
  linkLabel: NoticeText | null;
  endsAt: Date | null;
};

/**
 * Current notices for a portal home (People Portal or Partner Portal): published announcements for that portal or
 * "all", placed as a portal banner or in the notification centre (one row each, most important first), at most
 * `notices.portal_max`. No personal data: scoped by audience only. The caller checks the portal's switch.
 */
export async function listPortalNotices(audience: "talent" | "recruiter", locale: string): Promise<PortalNotice[]> {
  const max = await getSetting("notices.portal_max");
  const rows = await getActiveAnnouncements({ audience, placement: ["portal_banner", "notification_centre"], limit: Math.min(Math.max(Math.trunc(max) || 3, 1), 10) });
  return rows.map((a) => {
    const w = noticeWording(a, locale);
    return { id: a.id, kind: a.kind, title: w.title, body: w.body, linkUrl: a.linkUrl, linkLabel: w.linkLabel, endsAt: a.endsAt };
  });
}

/**
 * The public announcement bar and homepage banners in the visitor's language while `site.notice_languages` is on
 * (`?lang=` when given, else the saved public language; only Hindi and Telugu change anything). Any failure keeps
 * the English text.
 */
export async function localizePublicNotices(list: ActiveAnnouncement[], lang?: string | string[]): Promise<ActiveAnnouncement[]> {
  if (!list.length) return list;
  try {
    if (!(await isFeatureEnabled("site.notice_languages"))) return list;
    const requested = Array.isArray(lang) ? lang[0] : lang;
    const locale = noticeLocale(isPublicLocale(requested) ? requested : await getPublicLocale());
    return locale ? list.map((a) => localizeNotice(a, locale)) : list;
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Notice wording fell back to English", { errorName: error instanceof Error ? error.name : typeof error });
    return list;
  }
}

/** Kinds of the announcements on one Command Centre list page (for the "Type" column). */
export async function noticeKindsFor(ids: readonly string[]): Promise<Map<string, NoticeKind>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: announcements.id, kind: announcements.kind }).from(announcements).where(inArray(announcements.id, [...ids]));
  return new Map(rows.map((r) => [r.id, r.kind]));
}
