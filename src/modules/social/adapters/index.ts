import "server-only";

import type { SocialChannel } from "@/db/schema/social-posts";

import type { SocialAdapter } from "../types";
import { googleIndexingAdapter } from "./google-indexing";
import { facebookAdapter, instagramAdapter, instagramStoryAdapter } from "./meta";
import { telegramAdapter } from "./telegram";

/** The adapter per channel (x1 owns this map; x2 and x3 own the adapters). */
export const SOCIAL_ADAPTERS: Record<SocialChannel, SocialAdapter> = {
  facebook: facebookAdapter,
  instagram: instagramAdapter,
  instagram_story: instagramStoryAdapter,
  telegram: telegramAdapter,
  google: googleIndexingAdapter,
};
