/**
 * QR campaign tracker (client-safe): switches, permissions, paths and the English labels of the Command Centre
 * pages (admin is English only).
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import {
  QR_CAMPAIGN_KINDS,
  QR_CAMPAIGN_STATUSES,
  type QrCampaignKind,
  type QrCampaignResultKind,
  type QrCampaignStatus,
} from "@/db/schema/qr-campaigns";

export const QR_CAMPAIGNS_FEATURE = "ops.qr_campaigns" satisfies FeatureKey;
export const QR_CAMPAIGNS_LINKS_FEATURE = "ops.qr_campaigns_links" satisfies FeatureKey;
export const QR_CAMPAIGNS_RESULTS_FEATURE = "ops.qr_campaigns_results" satisfies FeatureKey;
export const QR_CAMPAIGNS_POSTER_FEATURE = "ops.qr_campaigns_poster" satisfies FeatureKey;

export const QR_CAMPAIGNS_VIEW = "content.view" satisfies PlatformPermission;
export const QR_CAMPAIGNS_EDIT = "content.edit" satisfies PlatformPermission;

export const QR_CAMPAIGNS_PATH = "/admin/campaigns";
export const QR_CAMPAIGN_SETTING_KEYS = ["qr_campaigns.cookie_days", "qr_campaigns.poster_line"] as const;
/** Printed under the QR code when qr_campaigns.poster_line is blank. */
export const DEFAULT_POSTER_LINE = "Scan to see jobs abroad";

export function campaignAdminPath(id: string): string {
  return `${QR_CAMPAIGNS_PATH}/${id}`;
}

/** The short link as typed or shared (counted as "link"). */
export function campaignShortPath(code: string): string {
  return `/q/${code}`;
}

/** The link inside the printed QR code (counted as "qr"). */
export function campaignQrPath(code: string): string {
  return `/q/${code}?s=qr`;
}

export const QR_CAMPAIGN_KIND_LABELS: Record<QrCampaignKind, string> = {
  village_poster: "Village poster",
  newspaper_ad: "Newspaper ad",
  iti_visit: "ITI visit",
  college_visit: "College visit",
  pamphlet: "Pamphlet",
  wall_painting: "Wall painting",
  bus_stand: "Bus stand poster",
  walk_in_drive: "Walk-in drive",
  radio: "Radio",
  whatsapp_group: "WhatsApp group",
  other: "Other",
};

export const QR_CAMPAIGN_STATUS_LABELS: Record<QrCampaignStatus, string> = {
  active: "Active",
  paused: "Paused",
  ended: "Ended",
};

/** What each status does, for the detail page. */
export const QR_CAMPAIGN_STATUS_HINTS: Record<QrCampaignStatus, string> = {
  active: "The link counts visits and remembers the campaign for CVs, bookings and call-backs.",
  paused: "The link still opens the page but counts nothing.",
  ended: "The link still opens the page but counts nothing. Kept for the record.",
};

export const QR_CAMPAIGN_STATUS_TONES: Record<QrCampaignStatus, "success" | "warning" | "neutral"> = {
  active: "success",
  paused: "warning",
  ended: "neutral",
};

export const QR_CAMPAIGN_RESULT_LABELS: Record<QrCampaignResultKind, string> = {
  cv: "CV",
  booking: "Booking",
  call_back: "Call-back",
};

export const QR_CAMPAIGN_KIND_OPTIONS = QR_CAMPAIGN_KINDS.map((value) => ({ value, label: QR_CAMPAIGN_KIND_LABELS[value] }));
export const QR_CAMPAIGN_STATUS_OPTIONS = QR_CAMPAIGN_STATUSES.map((value) => ({ value, label: QR_CAMPAIGN_STATUS_LABELS[value] }));
