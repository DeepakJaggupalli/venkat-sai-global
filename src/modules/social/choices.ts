import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import { SETTINGS, type SocialDefaultChannelsSetting } from "@/config/settings";
import { db, type DbOrTx } from "@/db";
import { socialPostChoices } from "@/db/schema";
import { SOCIAL_TICK_CHANNELS, type SocialTickChannel } from "@/db/schema/social-posts";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { f } from "@/lib/validation";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting, setSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

import { accountConnected, loadSocialCredentials } from "./credentials";
import { findSocialItem } from "./item-status";
import { isSocialOAuthAccount, SOCIAL_OAUTH_NOT_CONNECTED } from "./rules";
import type { SocialContentType, SocialSource } from "./types";

/**
 * "Also post to" choices (x4): the channels ticked for one item on its publishing screen, the admin defaults per
 * content type (social.default_channels on /admin/social/defaults) and the tick options shown to staff.
 * No saved choice = the defaults of the type. While social.publish_ticks is off, saved choices are ignored and every
 * item posts to the defaults of its type. Google Business Profile and LinkedIn (Wave 16) are optional: ticked per item
 * only, never part of the defaults.
 */

export const SOCIAL_CONTENT_TYPES = ["requirement_post", "news", "blog_post", "event", "notice", "worker_story", "training_batch"] as const satisfies readonly SocialContentType[];

export const SOCIAL_CONTENT_TYPE_LABELS: Record<SocialContentType, string> = {
  requirement_post: "Requirement posters",
  news: "News",
  blog_post: "Blog posts",
  event: "Events",
  notice: "Public notices",
  worker_story: "Worker stories",
  training_batch: "Training batches",
};

/** The switch that lets a content type be posted (each has social.posting as its parent). */
export const SOCIAL_CONTENT_TYPE_SWITCH: Record<SocialContentType, FeatureKey> = {
  requirement_post: "social.post_requirements",
  news: "social.post_news",
  blog_post: "social.post_news",
  event: "social.post_events",
  notice: "social.post_notices",
  worker_story: "social.post_stories",
  training_batch: "social.post_training",
};

/** Ticks follow the item's own publishing permission. */
export const SOCIAL_CONTENT_TYPE_PERMISSION: Record<SocialContentType, PlatformPermission> = {
  requirement_post: "content.edit",
  news: "content.edit",
  blog_post: "content.edit",
  event: "content.edit",
  notice: "announcements.manage",
  worker_story: "candidates.manage",
  training_batch: "training.manage",
};

export const SOCIAL_TICK_CHANNEL_LABELS: Record<SocialTickChannel, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  telegram: "Telegram",
  google: "Google",
  google_business: "Google Business Profile",
  linkedin: "LinkedIn",
};

const CHANNEL_SWITCH: Record<SocialTickChannel, FeatureKey> = {
  facebook: "social.facebook",
  instagram: "social.instagram",
  telegram: "social.telegram",
  google: "social.google_indexing",
  google_business: "social.google_business",
  linkedin: "social.linkedin",
};

/** Channels that can be ticked by default (social.default_channels); the optional ones are ticked per item only. */
export const SOCIAL_DEFAULT_CHANNELS = ["facebook", "instagram", "telegram", "google"] as const satisfies readonly SocialTickChannel[];
export type SocialDefaultChannel = (typeof SOCIAL_DEFAULT_CHANNELS)[number];

function isDefaultChannel(channel: SocialTickChannel): channel is SocialDefaultChannel {
  return (SOCIAL_DEFAULT_CHANNELS as readonly string[]).includes(channel);
}

/** Google takes job pages only (JobPosting): requirement posters. */
export function socialChannelsFor(type: SocialContentType): SocialTickChannel[] {
  return SOCIAL_TICK_CHANNELS.filter((channel) => channel !== "google" || type === "requirement_post");
}

/** Keeps known channels allowed for the type, once each, in the usual order. */
export function cleanSocialChannels(type: SocialContentType, channels: readonly string[] | null | undefined): SocialTickChannel[] {
  const wanted = new Set(channels ?? []);
  return socialChannelsFor(type).filter((channel) => wanted.has(channel));
}

/** The channels a type can have as defaults (the columns of /admin/social/defaults). */
export function socialDefaultChannelsFor(type: SocialContentType): SocialDefaultChannel[] {
  return socialChannelsFor(type).filter(isDefaultChannel);
}

function cleanDefaultChannels(type: SocialContentType, channels: readonly string[] | null | undefined): SocialDefaultChannel[] {
  return cleanSocialChannels(type, channels).filter(isDefaultChannel);
}

/** Ticks and the Posted to card show only while social.publish_ticks (and social.posting) and the type's switch are on. */
export async function socialTicksShown(type: SocialContentType): Promise<boolean> {
  return (await featureOn("social.publish_ticks")) && (await featureOn(SOCIAL_CONTENT_TYPE_SWITCH[type]));
}

/** Default channels per content type (a type missing from the saved setting keeps its built-in default). */
export async function getSocialDefaultChannels(): Promise<Record<SocialContentType, SocialDefaultChannel[]>> {
  const saved: SocialDefaultChannelsSetting = (await getSetting("social.default_channels")) ?? {};
  const builtIn = SETTINGS["social.default_channels"].default;
  return Object.fromEntries(SOCIAL_CONTENT_TYPES.map((type) => [type, cleanDefaultChannels(type, saved[type] ?? builtIn[type] ?? [])])) as Record<SocialContentType, SocialDefaultChannel[]>;
}

/** The ticks saved for an item; null = nobody chose (the defaults apply). */
export async function loadSocialChoice(source: SocialSource, tx: DbOrTx = db): Promise<SocialTickChannel[] | null> {
  const [row] = await tx
    .select({ channels: socialPostChoices.channels })
    .from(socialPostChoices)
    .where(and(eq(socialPostChoices.sourceType, source.type), eq(socialPostChoices.sourceId, source.id)))
    .limit(1);
  return row ? [...row.channels] : null;
}

/** Save (or replace) the ticks of an item. Callers authorise. */
export async function saveSocialChoice(source: SocialSource & { type: SocialContentType }, channels: readonly string[], actorUserId: string | null, tx: DbOrTx = db): Promise<SocialTickChannel[]> {
  const clean = cleanSocialChannels(source.type, channels);
  const now = new Date();
  await tx
    .insert(socialPostChoices)
    .values({ sourceType: source.type, sourceId: source.id, channels: clean, chosenByUserId: actorUserId })
    .onConflictDoUpdate({ target: [socialPostChoices.sourceType, socialPostChoices.sourceId], set: { channels: clean, chosenByUserId: actorUserId, updatedAt: now } });
  return clean;
}

/**
 * The ticks from a publishing form that creates the item (the Post requirement form): saved only while the ticks are
 * shown, and never in the way of publishing (a failure is logged and the defaults apply).
 */
export async function saveSocialChoiceQuietly(source: SocialSource & { type: SocialContentType }, channels: readonly string[], actorUserId: string): Promise<void> {
  try {
    if (!(await socialTicksShown(source.type))) return;
    const saved = await saveSocialChoice(source, channels, actorUserId);
    await audit({ action: "social.choices_saved", entityType: source.type, entityId: source.id, actorUserId, metadata: { channels: saved } });
  } catch (error) {
    logger.warn("Could not save the Also post to choice", { sourceType: source.type, sourceId: source.id, error });
  }
}

/** The channels an item posts to: its saved ticks (while ticks are on), else the defaults of its type. */
export async function resolveSocialChannels(source: SocialSource & { type: SocialContentType }, ticksOn: boolean, tx: DbOrTx = db): Promise<SocialTickChannel[]> {
  const chosen = ticksOn ? await loadSocialChoice(source, tx) : null;
  return cleanSocialChannels(source.type, chosen ?? (await getSocialDefaultChannels())[source.type]);
}

export type SocialTickOption = {
  channel: SocialTickChannel;
  label: string;
  checked: boolean;
  /** Switched on and connected; an unavailable channel shows disabled with its note. */
  available: boolean;
  note: string | null;
};

/**
 * Is each channel's account connected? Instagram posts with the Page token; Google Business Profile and LinkedIn
 * count only after the owner's login and the choice of location or Page (an app saved alone is not connected).
 */
async function connectedChannels(): Promise<Record<SocialTickChannel, boolean>> {
  const credentials = await loadSocialCredentials();
  return Object.fromEntries(SOCIAL_TICK_CHANNELS.map((channel) => [channel, accountConnected(credentials, channel)])) as Record<SocialTickChannel, boolean>;
}

const TICK_LABELS: Partial<Record<SocialTickChannel, string>> = {
  google: "Google (job listing)",
  google_business: "Google Business Profile (update)",
  linkedin: "LinkedIn Page",
};

/**
 * The "Also post to" tick list for a content type: checked = the saved choice when given, else the defaults. Empty
 * while social.publish_ticks, social.posting or the type's switch is off (the form then shows no ticks). The optional
 * channels (Google Business Profile, LinkedIn) are left out while their switch is off and show "needs a one-time
 * approval and login" until the owner connects them.
 */
export async function socialTickOptions(type: SocialContentType, chosen?: readonly SocialTickChannel[] | null): Promise<SocialTickOption[]> {
  if (!(await socialTicksShown(type))) return [];
  const [defaults, connected, storyOn] = await Promise.all([getSocialDefaultChannels(), connectedChannels(), featureOn("social.instagram_story")]);
  const checked = new Set<SocialTickChannel>(chosen ?? defaults[type]);
  const options = await Promise.all(
    socialChannelsFor(type).map(async (channel): Promise<SocialTickOption | null> => {
      const switchedOn = await featureOn(CHANNEL_SWITCH[channel]);
      const optional = isSocialOAuthAccount(channel);
      if (optional && !switchedOn) return null;
      const available = switchedOn && connected[channel];
      const label = channel === "instagram" ? (storyOn ? "Instagram (feed and story)" : "Instagram (feed)") : (TICK_LABELS[channel] ?? SOCIAL_TICK_CHANNEL_LABELS[channel]);
      const notConnected = optional ? SOCIAL_OAUTH_NOT_CONNECTED.toLowerCase() : "not connected";
      return { channel, label, checked: available && checked.has(channel), available, note: !switchedOn ? "switched off" : !connected[channel] ? notConnected : null };
    }),
  );
  return options.filter((option): option is SocialTickOption => option !== null);
}

// ---------------------------------------------------------------------------
// Staff saves (the Posted to card and the defaults page)
// ---------------------------------------------------------------------------

const channelList = z.array(z.enum(SOCIAL_TICK_CHANNELS)).max(SOCIAL_TICK_CHANNELS.length).default([]);

/** The Posted to card's tick form (hidden socialChoice=1 so "nothing ticked" saves an empty list). */
export const socialChoiceSchema = z.object({
  sourceType: z.enum(SOCIAL_CONTENT_TYPES),
  sourceId: f.uuid(),
  socialChoice: f.bool(),
  socialChannels: channelList,
});
export type SocialChoiceInput = z.output<typeof socialChoiceSchema>;

const defaultChannelList = z.array(z.enum(SOCIAL_DEFAULT_CHANNELS)).max(SOCIAL_DEFAULT_CHANNELS.length).default([]);

/** /admin/social/defaults: one list of channels per content type (checkbox names "<type>[]"). */
export const socialDefaultsSchema = z.object({
  requirement_post: defaultChannelList,
  news: defaultChannelList,
  blog_post: defaultChannelList,
  event: defaultChannelList,
  notice: defaultChannelList,
  worker_story: defaultChannelList,
  training_batch: defaultChannelList,
});
export type SocialDefaultsInput = z.output<typeof socialDefaultsSchema>;

/**
 * Staff tick an item before it goes live: the item's own permission, the item must exist (a staff notice, our own
 * batch), and it must not have been posted or published yet (the card then shows the Posted to lines instead).
 */
export async function saveSocialChoiceAsStaff(ctx: StaffContext, input: SocialChoiceInput): Promise<SocialTickChannel[]> {
  const type = input.sourceType;
  if (!staffCan(ctx, SOCIAL_CONTENT_TYPE_PERMISSION[type])) throw new ActionError("You do not have permission to change where this item is posted.", { code: "forbidden" });
  if (!(await socialTicksShown(type))) throw new ActionError("Posting this kind of item is switched off.", { code: "feature_off" });
  const source = { type, id: input.sourceId };
  const item = await findSocialItem(source);
  if (!item || !item.choosable) throw new ActionError("This item can no longer be changed here.", { code: "stale" });
  if (item.everPublished) throw new ActionError("This item is already on the website. The choice applies only before it is published.", { code: "stale" });
  const saved = await saveSocialChoice(source, input.socialChannels, ctx.user.id);
  await audit({ action: "social.choices_saved", entityType: type, entityId: input.sourceId, actorUserId: ctx.user.id, metadata: { channels: saved } });
  return saved;
}

/** Save the default channels of every content type (settings.manage). */
export async function saveSocialDefaults(ctx: StaffContext, input: SocialDefaultsInput): Promise<void> {
  if (!staffCan(ctx, "settings.manage")) throw new ActionError("You need the settings permission to change the defaults.", { code: "forbidden" });
  const before = await getSocialDefaultChannels();
  const next = Object.fromEntries(SOCIAL_CONTENT_TYPES.map((type) => [type, cleanDefaultChannels(type, input[type])])) as Record<SocialContentType, SocialDefaultChannel[]>;
  await setSetting("social.default_channels", next, ctx.user.id);
  await audit({
    action: "social.defaults_saved",
    entityType: "platform_setting",
    entityId: "social.default_channels",
    actorUserId: ctx.user.id,
    metadata: { label: SETTINGS["social.default_channels"].label, from: before, to: next },
  });
}
