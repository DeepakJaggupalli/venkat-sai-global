/**
 * Post everywhere: the "Also post to" ticks staff saved for one item (social.publish_ticks). Layer 50 — after core
 * (users) and social-posts (49); imports nothing from a later layer.
 *
 * Saved on the publishing screen (Post requirement form, the CMS editor sidebar, notice, worker story and training
 * batch pages) before the item goes live or while it waits for approval. When the item is published or approved, the
 * publish hook queues one social_posts row per ticked channel. No row = the admin defaults for the content type
 * (social.default_channels). An empty list = staff unticked everything. Never seeded.
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { emptyTextArray, pk, timestamps } from "./_shared";
import { users } from "./core";
import { SOCIAL_SOURCE_TYPES, SOCIAL_TICK_CHANNELS } from "./social-posts";

export const socialPostChoices = pgTable(
  "social_post_choices",
  {
    id: pk(),
    sourceType: text({ enum: SOCIAL_SOURCE_TYPES }).notNull(),
    /** Id of the item (no FK: several tables). */
    sourceId: uuid().notNull(),
    channels: text({ enum: SOCIAL_TICK_CHANNELS }).array().notNull().default(emptyTextArray),
    chosenByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("social_post_choices_source_uq").on(t.sourceType, t.sourceId),
    index("social_post_choices_chosen_by_idx").on(t.chosenByUserId),
    check("social_post_choices_type_chk", sql`${t.sourceType} <> 'test'`),
  ],
);

export type SocialPostChoiceRow = typeof socialPostChoices.$inferSelect;
