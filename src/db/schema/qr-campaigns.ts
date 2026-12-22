/**
 * QR campaign tracker (ops.qr_campaigns). Layer 60 — after core (users), cv_submissions (layer 12), bookings and
 * callback_requests (47); imports nothing from a later layer.
 *
 * Staff create a campaign for each offline place we advertise (a village poster, a newspaper ad, an ITI visit, a
 * pamphlet...). Each campaign has a short link /q/<code> and a QR code of it (ops.qr_campaigns_links). The link adds
 * one to the day's visit count for the campaign (a number only: no IP, no cookie id, no visitor row; the same rules as
 * share_kit_visits), remembers the campaign code in the vsg_cmp cookie (code only, qr_campaigns.cookie_days days) and
 * redirects to the campaign's landing page. A CV, a test or training booking or a call-back request sent while the
 * cookie is there adds one qr_campaign_results row (ops.qr_campaigns_results), so the tracker shows visits, CVs,
 * bookings and call-backs per campaign. Never seeded.
 *
 * Money: an optional cost of the campaign (a newspaper ad) is stored with its own currency and is never added across
 * currencies.
 */
import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, currencyCode, moneyMinor, pk, timestamps } from "./_shared";
import { slotBookings } from "./bookings";
import { callbackRequests } from "./callback-requests";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";

/** Where the campaign was run (labels in src/modules/qr-campaigns). */
export const QR_CAMPAIGN_KINDS = ["village_poster", "newspaper_ad", "iti_visit", "college_visit", "pamphlet", "wall_painting", "bus_stand", "walk_in_drive", "radio", "whatsapp_group", "other"] as const;
export type QrCampaignKind = (typeof QR_CAMPAIGN_KINDS)[number];

/** active = the link counts and remembers · paused = the link still opens the landing page but counts nothing · ended = the same as paused, kept for the record. */
export const QR_CAMPAIGN_STATUSES = ["active", "paused", "ended"] as const;
export type QrCampaignStatus = (typeof QR_CAMPAIGN_STATUSES)[number];

/** qr = the link was opened from the printed QR code (/q/<code>?s=qr) · link = typed or shared as text. */
export const QR_CAMPAIGN_CHANNELS = ["qr", "link"] as const;
export type QrCampaignChannel = (typeof QR_CAMPAIGN_CHANNELS)[number];

/** What a visitor did after the link: sent a CV, booked a test or training seat, asked for a call back. */
export const QR_CAMPAIGN_RESULT_KINDS = ["cv", "booking", "call_back"] as const;
export type QrCampaignResultKind = (typeof QR_CAMPAIGN_RESULT_KINDS)[number];

/** Short code in /q/<code>: lower-case letters, digits and hyphens. */
export const QR_CAMPAIGN_CODE_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
export const QR_CAMPAIGN_NAME_MAX = 120;
export const QR_CAMPAIGN_PLACE_MAX = 120;
export const QR_CAMPAIGN_NOTES_MAX = 1000;
export const QR_CAMPAIGN_LANDING_MAX = 200;

export const qrCampaigns = pgTable(
  "qr_campaigns",
  {
    id: pk(),
    /** /q/<code>; unique, never reused (an ended campaign keeps its code). */
    code: text().notNull(),
    name: text().notNull(),
    kind: text({ enum: QR_CAMPAIGN_KINDS }).notNull().default("other"),
    status: text({ enum: QR_CAMPAIGN_STATUSES }).notNull().default("active"),
    /** Village, town, newspaper or institute name, as staff type it. */
    place: text(),
    /** Public page the link opens (a relative path such as /, /send-cv or /requirements/<slug>); checked against the switches by the service. */
    landingPath: text().notNull().default("/"),
    startsOn: date({ mode: "string" }),
    endsOn: date({ mode: "string" }),
    /** Optional cost of the campaign in its own currency (never added across currencies). */
    costMinor: moneyMinor(),
    costCurrency: currencyCode(),
    /** Staff-only notes. */
    notes: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("qr_campaigns_code_uq").on(t.code),
    index("qr_campaigns_status_idx").on(t.status, t.createdAt),
    index("qr_campaigns_created_by_idx").on(t.createdByUserId),
    check("qr_campaigns_code_chk", sql`${t.code} ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'`),
    check("qr_campaigns_name_chk", sql`btrim(${t.name}) <> '' and char_length(${t.name}) <= 120`),
    check("qr_campaigns_place_chk", sql`${t.place} is null or char_length(${t.place}) <= 120`),
    check("qr_campaigns_notes_chk", sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
    check("qr_campaigns_landing_chk", sql`left(${t.landingPath}, 1) = '/' and left(${t.landingPath}, 2) <> '//' and char_length(${t.landingPath}) <= 200`),
    check("qr_campaigns_dates_chk", sql`${t.endsOn} is null or ${t.startsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
    check("qr_campaigns_cost_chk", sql`(${t.costMinor} is null) = (${t.costCurrency} is null) and (${t.costMinor} is null or ${t.costMinor} >= 0)`),
  ],
);

export const qrCampaignVisits = pgTable(
  "qr_campaign_visits",
  {
    id: pk(),
    campaignId: uuid()
      .notNull()
      .references(() => qrCampaigns.id, { onDelete: "cascade" }),
    /** India date of the visits (YYYY-MM-DD). */
    day: date({ mode: "string" }).notNull(),
    channel: text({ enum: QR_CAMPAIGN_CHANNELS }).notNull().default("link"),
    visits: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("qr_campaign_visits_campaign_day_channel_uq").on(t.campaignId, t.day, t.channel),
    index("qr_campaign_visits_day_idx").on(t.day),
    check("qr_campaign_visits_visits_chk", sql`${t.visits} >= 0`),
  ],
);

/**
 * One row per CV, booking or call-back that came after a campaign link. The record it points to may later be erased
 * (set null): the row then still counts for the campaign but names no one.
 */
export const qrCampaignResults = pgTable(
  "qr_campaign_results",
  {
    id: pk(),
    campaignId: uuid()
      .notNull()
      .references(() => qrCampaigns.id, { onDelete: "cascade" }),
    kind: text({ enum: QR_CAMPAIGN_RESULT_KINDS }).notNull(),
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "set null" }),
    slotBookingId: uuid().references(() => slotBookings.id, { onDelete: "set null" }),
    callbackRequestId: uuid().references(() => callbackRequests.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    index("qr_campaign_results_campaign_idx").on(t.campaignId, t.kind, t.createdAt),
    uniqueIndex("qr_campaign_results_cv_uq").on(t.cvSubmissionId).where(sql`${t.cvSubmissionId} is not null`),
    uniqueIndex("qr_campaign_results_booking_uq").on(t.slotBookingId).where(sql`${t.slotBookingId} is not null`),
    uniqueIndex("qr_campaign_results_callback_uq").on(t.callbackRequestId).where(sql`${t.callbackRequestId} is not null`),
    check("qr_campaign_results_one_target_chk", sql`num_nonnulls(${t.cvSubmissionId}, ${t.slotBookingId}, ${t.callbackRequestId}) <= 1`),
    check(
      "qr_campaign_results_kind_chk",
      sql`(${t.kind} = 'cv' or ${t.cvSubmissionId} is null) and (${t.kind} = 'booking' or ${t.slotBookingId} is null) and (${t.kind} = 'call_back' or ${t.callbackRequestId} is null)`,
    ),
  ],
);

export type QrCampaignRow = typeof qrCampaigns.$inferSelect;
export type QrCampaignVisitRow = typeof qrCampaignVisits.$inferSelect;
export type QrCampaignResultRow = typeof qrCampaignResults.$inferSelect;
