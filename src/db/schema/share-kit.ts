/**
 * Share kit for job sites without an API (social.share_kit, social.share_kit_links). Layer 51 — after core and content
 * (cms_entries, 15); imports nothing from a later layer.
 *
 * Staff copy ready text and the poster in the right size to Naukri, Naukrigulf, Indeed, Apna, WorkIndia, Shine,
 * foundit, LinkedIn, Facebook groups and WhatsApp. Every link they paste is /go/<site>/<poster slug>: the route adds one
 * to the day's visit count for that poster and site (a number only: no IP, no cookie id, no visitor row), remembers the
 * site key for the CV form (vsg_via cookie, site key only) and redirects to the requirement page. CVs sent after that
 * carry cv_submissions.shareSite, so the share kit shows visits and CVs per site. Never seeded.
 */
import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps } from "./_shared";
import { cmsEntries } from "./content";

/** Site keys: built-in ones (naukri, naukrigulf, indeed, ...) and custom sites added in admin. */
export const SHARE_SITE_KEY_RE = /^[a-z0-9_]{2,32}$/;

export const shareKitVisits = pgTable(
  "share_kit_visits",
  {
    id: pk(),
    /** The requirement poster (cms_entries, collection requirement_posts). */
    entryId: uuid()
      .notNull()
      .references(() => cmsEntries.id, { onDelete: "cascade" }),
    siteKey: text().notNull(),
    /** India date of the visits (YYYY-MM-DD). */
    day: date({ mode: "string" }).notNull(),
    visits: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("share_kit_visits_entry_site_day_uq").on(t.entryId, t.siteKey, t.day),
    index("share_kit_visits_day_idx").on(t.day),
    check("share_kit_visits_site_chk", sql`${t.siteKey} ~ '^[a-z0-9_]{2,32}$'`),
    check("share_kit_visits_visits_chk", sql`${t.visits} >= 0`),
  ],
);

export type ShareKitVisitRow = typeof shareKitVisits.$inferSelect;
