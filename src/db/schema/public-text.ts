/**
 * Website text overrides (site.text_overrides, site.text_overrides_heroes, site.text_preview). Layer 52 — references
 * users (core) only; imports nothing from a later layer.
 *
 * Staff replace the code text of public pages (headings, intros, buttons) in English, Hindi or Telugu without a code
 * change. `scope` is a message namespace ("public-marketing", "worker-tools", ...) or a page hero ("page:/about");
 * `key` is the message key ("hero.title"). `value` is the live text (null = the code text again, after a revert);
 * `draftValue` is a saved draft shown only in staff preview until published. Every save, publish, revert and discard
 * is kept in public_text_history (the text only, never anyone's personal data). Never seeded.
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";

/** Languages a text can be overridden in (the People Portal languages; Odia and Arabic keep the code text). */
export const PUBLIC_TEXT_LOCALES = ["en", "hi", "te"] as const;
export type PublicTextLocale = (typeof PUBLIC_TEXT_LOCALES)[number];

export const PUBLIC_TEXT_ACTIONS = ["draft_saved", "published", "reverted", "draft_discarded"] as const;
export type PublicTextAction = (typeof PUBLIC_TEXT_ACTIONS)[number];

/** Longest text a staff member can enter for one key. */
export const PUBLIC_TEXT_MAX_LENGTH = 2000;

/** "public-marketing" (a namespace) or "page:/about" (the hero of one public page). */
export const PUBLIC_TEXT_SCOPE_RE = /^([a-z][a-z0-9-]{1,40}|page:\/[a-z0-9/_-]{0,200})$/;
export const PUBLIC_TEXT_KEY_RE = /^[A-Za-z0-9_.-]{1,120}$/;

export const publicTextOverrides = pgTable(
  "public_text_overrides",
  {
    id: pk(),
    scope: text().notNull(),
    key: text().notNull(),
    locale: text({ enum: PUBLIC_TEXT_LOCALES }).notNull(),
    /** Live text; null = the code text (never set, or reverted). */
    value: text(),
    /** Saved but not published (shown only in staff preview); null = no draft. */
    draftValue: text(),
    draftUpdatedAt: tstz(),
    draftByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    publishedAt: tstz(),
    publishedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("public_text_overrides_scope_key_locale_uq").on(t.scope, t.key, t.locale),
    index("public_text_overrides_draft_by_idx").on(t.draftByUserId),
    index("public_text_overrides_published_by_idx").on(t.publishedByUserId),
    check("public_text_overrides_scope_chk", sql`${t.scope} ~ '^([a-z][a-z0-9-]{1,40}|page:/[a-z0-9/_-]{0,200})$'`),
    check("public_text_overrides_key_chk", sql`${t.key} ~ '^[A-Za-z0-9_.-]{1,120}$'`),
    check("public_text_overrides_value_len_chk", sql`${t.value} is null or char_length(${t.value}) <= 2000`),
    check("public_text_overrides_draft_len_chk", sql`${t.draftValue} is null or char_length(${t.draftValue}) <= 2000`),
  ],
);

export const publicTextHistory = pgTable(
  "public_text_history",
  {
    id: pk(),
    overrideId: uuid()
      .notNull()
      .references(() => publicTextOverrides.id, { onDelete: "cascade" }),
    action: text({ enum: PUBLIC_TEXT_ACTIONS }).notNull(),
    /** The text after the action (null = the code text). */
    value: text(),
    /** The live text before the action (null = the code text). */
    previousValue: text(),
    actorUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    index("public_text_history_override_idx").on(t.overrideId, t.createdAt),
    index("public_text_history_actor_idx").on(t.actorUserId),
    check("public_text_history_value_len_chk", sql`${t.value} is null or char_length(${t.value}) <= 2000`),
    check("public_text_history_previous_len_chk", sql`${t.previousValue} is null or char_length(${t.previousValue}) <= 2000`),
  ],
);

export type PublicTextOverrideRow = typeof publicTextOverrides.$inferSelect;
export type PublicTextHistoryRow = typeof publicTextHistory.$inferSelect;
