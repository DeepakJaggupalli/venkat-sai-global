import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import { SETTINGS } from "@/config/settings";
import { db } from "@/db";
import { cmsEntries } from "@/db/schema";
import type { SocialChannel } from "@/db/schema/social-posts";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting, getSettings, setSetting } from "@/modules/settings";

import {
  BUILT_IN_CAPTION_TEMPLATES,
  CAPTION_CONTENT_TYPES,
  CAPTION_LIMITS,
  captionTypeOf,
  captionValues,
  effectiveTemplate,
  fillCaption,
  normalizeTemplate,
  type CaptionLines,
  type CaptionTemplatesInput,
  type CaptionValues,
} from "./caption-templates";
import { loadSocialSourceDetails } from "./sources";
import type { SocialContentType, SocialSourceDetails } from "./types";

/**
 * Captions per channel from the content type's template (social.caption_templates or the built-in one) and the
 * Social captions lines: social.no_fee_line (always printed; blank = the default text), social.registration_line,
 * social.hashtags and social.extra_line (only when set).
 */

const TEMPLATES_KEY = "social.caption_templates";

/** The Social captions lines as saved (the no-fee line falls back to its default when blank). */
export async function loadCaptionLines(): Promise<CaptionLines> {
  const s = await getSettings(["social.no_fee_line", "social.registration_line", "social.hashtags", "social.extra_line"]);
  return {
    noFeeLine: s["social.no_fee_line"].trim() || SETTINGS["social.no_fee_line"].default,
    registrationLine: s["social.registration_line"],
    hashtags: s["social.hashtags"],
    extraLine: s["social.extra_line"],
  };
}

/**
 * The caption for one channel, with the no-fee line always included, the registration line, hashtags and the extra
 * Telugu/Hindi line when set, trimmed to the channel's limit (CAPTION_LIMITS: Telegram 1024, Google Business Profile 1500, Instagram 2200,
 * LinkedIn 3000, Facebook 5000).
 * `url` is the link to print (with tracking tags).
 */
export async function renderSocialCaption(details: SocialSourceDetails, channel: SocialChannel, url: string): Promise<string> {
  const [lines, saved] = await Promise.all([loadCaptionLines(), getSetting(TEMPLATES_KEY)]);
  const template = effectiveTemplate(captionTypeOf(details), saved);
  return fillCaption(template, captionValues(details, lines, url), CAPTION_LIMITS[channel]);
}

/** Saved templates (only the types with their own text). */
export async function loadSavedCaptionTemplates(): Promise<Partial<Record<SocialContentType, string>>> {
  const saved = await getSetting(TEMPLATES_KEY);
  const out: Partial<Record<SocialContentType, string>> = {};
  for (const type of CAPTION_CONTENT_TYPES) {
    const value = saved?.[type];
    if (typeof value === "string" && value.trim()) out[type] = normalizeTemplate(value);
  }
  return out;
}

export type CaptionPreview = { state: "ok"; values: CaptionValues; posterTitle: string } | { state: "none" } | { state: "unavailable" };

/** Facts of the newest published requirement poster for the admin preview (any problem → a calm fallback). */
export async function loadCaptionPreview(): Promise<CaptionPreview> {
  try {
    const [row] = await db
      .select({ id: cmsEntries.id })
      .from(cmsEntries)
      .where(and(eq(cmsEntries.collection, "requirement_posts"), eq(cmsEntries.status, "published"), isNull(cmsEntries.deletedAt)))
      .orderBy(desc(cmsEntries.publishedAt))
      .limit(1);
    if (!row) return { state: "none" };
    const [details, lines] = await Promise.all([loadSocialSourceDetails({ type: "requirement_post", id: row.id }), loadCaptionLines()]);
    if (!details) return { state: "none" };
    return { state: "ok", values: captionValues(details, lines, details.applyUrl ?? details.url), posterTitle: details.title };
  } catch (error) {
    logger.warn("social: caption preview unavailable", { error });
    return { state: "unavailable" };
  }
}

/**
 * Save the caption templates (settings.manage). A template equal to the built-in one, or blank, is not stored: the
 * built-in one applies. Audited with the changed content types only.
 */
export async function saveCaptionTemplates(ctx: StaffContext, input: CaptionTemplatesInput): Promise<{ changed: SocialContentType[] }> {
  if (!staffCan(ctx, "settings.manage")) throw new ActionError("You do not have permission to change the caption templates.", { code: "forbidden" });
  const before = await loadSavedCaptionTemplates();
  const next: Partial<Record<SocialContentType, string>> = {};
  const changed: SocialContentType[] = [];
  for (const type of CAPTION_CONTENT_TYPES) {
    const value = normalizeTemplate(input[type] ?? "");
    if (value && value !== BUILT_IN_CAPTION_TEMPLATES[type]) next[type] = value;
    if ((before[type] ?? "") !== (next[type] ?? "")) changed.push(type);
  }
  if (!changed.length) return { changed };
  await setSetting(TEMPLATES_KEY, next, ctx.user.id);
  await audit({
    action: "social.captions_saved",
    entityType: "platform_setting",
    entityId: TEMPLATES_KEY,
    actorUserId: ctx.user.id,
    actorType: "staff",
    metadata: { label: SETTINGS[TEMPLATES_KEY].label, changedTypes: changed },
  });
  return { changed };
}
