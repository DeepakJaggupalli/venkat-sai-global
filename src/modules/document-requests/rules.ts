/**
 * Pure document request logic (client-safe, unit-tested): limits, setting bounds, the item picker presets, admin labels
 * and tones, request and item states, the WhatsApp message kind, reminder timing, completion, the profile document
 * type an accepted item becomes, and the paths of the pages.
 */
import type { Tone } from "@/components/shared/tones";
import type { CandidateDocumentType } from "@/db/schema/candidates";
import {
  type DocumentRequestItemKind,
  type DocumentRequestItemStatus,
  type DocumentRequestLanguage,
  type DocumentRequestStatus,
} from "@/db/schema/document-requests";
import { CV_DOCUMENT_ACCEPT, CV_DOCUMENT_MAX_BYTES } from "@/modules/operations/cv-submission-schemas";

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

/** Items staff can ask for in one go (dialog, bulk). */
export const MAX_ITEMS_PER_REQUEST = 12;
/** Items one request can hold after merges (document_request_items_position_chk). */
export const MAX_ITEMS_TOTAL = 20;
/** Uploads ever made for one item (document_request_items_upload_count_chk allows 20; the service stops at 10). */
export const MAX_UPLOADS_PER_ITEM = 10;
/** People asked at once from a requirement's shortlists. */
export const BULK_MAX_PEOPLE = 100;
export const TITLE_MAX = 80;
export const NOTE_MAX = 300;
export const REASON_MIN = 3;
export const REASON_MAX = 300;
/** One file per upload, well under the 4.5 MB request limit: the CV document limit and file types. */
export const UPLOAD_MAX_BYTES = CV_DOCUMENT_MAX_BYTES;
export const UPLOAD_ACCEPT = CV_DOCUMENT_ACCEPT;
/** WhatsApp chats one staff member may open from requests in ten minutes (its own key, not the batch one). */
export const OPEN_BURST = { limit: 40, windowSeconds: 600 } as const;
/** Request creations per staff member per hour (a bulk run counts once). */
export const CREATE_BURST = { limit: 60, windowSeconds: 3600 } as const;
/** Uploads per request and per network per hour. */
export const UPLOAD_BURST = { perRequest: 30, perIp: 60, windowSeconds: 3600 } as const;
/** No reminder when the link ends within this many hours (a reminder would arrive with a dead link). */
export const REMINDER_EXPIRY_MARGIN_HOURS = 12;
/** lastOpenedAt is written at most once in this many minutes. */
export const OPEN_RECORD_MINUTES = 60;
/** reminderCount and sentCount stay inside document_requests_counts_chk. */
export const MAX_REMINDER_COUNT = 50;
export const MAX_SENT_COUNT = 1000;
export const MAX_LINK_VERSION = 1000;

// ---------------------------------------------------------------------------
// Settings (bounds as in the settings catalogue)
// ---------------------------------------------------------------------------

type Bounds = { default: number; min: number; max: number };
export const LINK_DAYS: Bounds = { default: 14, min: 1, max: 60 };
export const REMINDER_DAYS: Bounds = { default: 3, min: 1, max: 14 };
export const MAX_REMINDERS: Bounds = { default: 2, min: 0, max: 5 };
export const KEEP_DAYS: Bounds = { default: 180, min: 30, max: 730 };

/** A stored setting clamped to its bounds (a bad value falls back to the default). */
export function clampSetting(value: unknown, bounds: Bounds): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  if (!Number.isFinite(n)) return bounds.default;
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(n)));
}

export type ReminderSettings = { reminderDays: number; maxReminders: number };

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

export const ADMIN_PATH = "/admin/document-requests";
export const PORTAL_PATH = "/talent/document-requests";
export const PUBLIC_UPLOAD_PATH = "/documents/upload";
export const PORTAL_UPLOAD_PATH = "/talent/document-requests/upload";

export function adminRequestHref(id: string): string {
  return `${ADMIN_PATH}/${id}`;
}

export function whatsappRoutePath(id: string): string {
  return `${ADMIN_PATH}/${id}/whatsapp`;
}

/** The page to ask for documents: one person (a website CV or a profile), or the people on a requirement's shortlists. */
export function newRequestHref(target: { cvSubmissionId: string } | { candidateId: string } | { requirementId: string; shortlistId?: string }): string {
  const q = new URLSearchParams();
  if ("requirementId" in target) {
    q.set("requirement", target.requirementId);
    if (target.shortlistId) q.set("shortlist", target.shortlistId);
  } else if ("cvSubmissionId" in target) {
    q.set("cv", target.cvSubmissionId);
  } else {
    q.set("candidate", target.candidateId);
  }
  return `${ADMIN_PATH}/new?${q.toString()}`;
}

/** Path of the person's page for a token. */
export function personLinkPath(token: string): string {
  return `/documents/${encodeURIComponent(token)}`;
}

// ---------------------------------------------------------------------------
// Labels (admin, English)
// ---------------------------------------------------------------------------

export const REQUEST_STATUS_LABELS: Record<DocumentRequestStatus, string> = {
  open: "Open",
  completed: "Completed",
  expired: "Link expired",
  stopped: "Link stopped",
};

export const REQUEST_STATUS_TONES: Record<DocumentRequestStatus, Tone> = { open: "info", completed: "success", expired: "neutral", stopped: "neutral" };

export const ITEM_STATUS_LABELS: Record<DocumentRequestItemStatus, string> = {
  needed: "Waiting for the person",
  uploaded: "To review",
  accepted: "Accepted",
  ask_again: "Asked again",
  not_needed: "Not needed",
};

export const ITEM_STATUS_TONES: Record<DocumentRequestItemStatus, Tone> = { needed: "neutral", uploaded: "warning", accepted: "success", ask_again: "danger", not_needed: "neutral" };

export const LANGUAGE_LABELS: Record<DocumentRequestLanguage, string> = { en: "English", hi: "Hindi", te: "Telugu" };

export const REVIEW_DECISIONS = ["accept", "ask_again", "not_needed"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const LIST_TABS = ["review", "to_send", "reminder_due", "open", "closed"] as const;
export type ListTab = (typeof LIST_TABS)[number];
export const LIST_TAB_LABELS: Record<ListTab, string> = { review: "To review", to_send: "To send", reminder_due: "Reminder due", open: "Open", closed: "Closed" };

export const BULK_DECISIONS = ["interview", "all"] as const;
export type BulkDecision = (typeof BULK_DECISIONS)[number];

export const WHATSAPP_KINDS = ["first", "again", "reminder"] as const;
export type WhatsappKind = (typeof WHATSAPP_KINDS)[number];
export const WHATSAPP_KIND_LABELS: Record<WhatsappKind, string> = { first: "Send on WhatsApp", again: "Ask again on WhatsApp", reminder: "Send a WhatsApp reminder" };

/** Kinds that hold several files: staff give each one a title ("ITI welder certificate"). "other" needs one. */
export const TITLED_KINDS: readonly DocumentRequestItemKind[] = ["certificate", "licence", "experience_letter", "other"];

export function needsTitle(kind: DocumentRequestItemKind): boolean {
  return kind === "other";
}

/** Quick picks in the "Ask for documents" dialog; a preset adds one or more items. */
export type ItemPreset = { key: string; label: string; items: { kind: DocumentRequestItemKind }[] };
export const ITEM_PRESETS: readonly ItemPreset[] = [
  { key: "passport", label: "Passport copy (first and last page)", items: [{ kind: "passport_first_page" }, { kind: "passport_last_page" }] },
  { key: "passport_cover", label: "Passport cover", items: [{ kind: "passport_cover" }] },
  { key: "photo", label: "Photo", items: [{ kind: "photo" }] },
  { key: "certificate", label: "Certificate", items: [{ kind: "certificate" }] },
  { key: "licence", label: "Licence", items: [{ kind: "licence" }] },
  { key: "experience_letter", label: "Experience letter", items: [{ kind: "experience_letter" }] },
  { key: "medical_report", label: "Medical report", items: [{ kind: "medical_report" }] },
  { key: "police_clearance", label: "Police clearance (PCC)", items: [{ kind: "police_clearance" }] },
  { key: "other", label: "Other", items: [{ kind: "other" }] },
];

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export type ItemInput = { kind: DocumentRequestItemKind; title?: string | null };

/** The identity of an item inside a request (document_request_items_kind_uq). */
export function itemKey(item: ItemInput): string {
  return `${item.kind}:${(item.title ?? "").trim().toLowerCase()}`;
}

type ItemLike = { kind: DocumentRequestItemKind; title: string | null; status: DocumentRequestItemStatus };

/**
 * Merging new items into an open request: items not asked yet are added, items marked "Not needed" are asked again,
 * everything else (waiting, uploaded, accepted, asked again) is left alone.
 */
export function planItemMerge(existing: readonly ItemLike[], incoming: readonly ItemInput[]): { add: ItemInput[]; reopen: string[] } {
  const byKey = new Map(existing.map((i) => [itemKey(i), i]));
  const add: ItemInput[] = [];
  const reopen: string[] = [];
  const seen = new Set<string>();
  for (const item of incoming) {
    const key = itemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    const found = byKey.get(key);
    if (!found) add.push({ kind: item.kind, title: item.title?.trim() || null });
    else if (found.status === "not_needed") reopen.push(key);
  }
  return { add, reopen };
}

export type ItemCounts = { total: number; toSend: number; waitingReview: number; accepted: number; notNeeded: number };

export function itemCounts(items: readonly { status: DocumentRequestItemStatus }[]): ItemCounts {
  const counts: ItemCounts = { total: items.length, toSend: 0, waitingReview: 0, accepted: 0, notNeeded: 0 };
  for (const { status } of items) {
    if (status === "needed" || status === "ask_again") counts.toSend += 1;
    else if (status === "uploaded") counts.waitingReview += 1;
    else if (status === "accepted") counts.accepted += 1;
    else counts.notNeeded += 1;
  }
  return counts;
}

/** The person can upload for this item (a new upload replaces one that is waiting for review). */
export function canUploadItem(status: DocumentRequestItemStatus): boolean {
  return status === "needed" || status === "ask_again" || status === "uploaded";
}

/** Nothing left: every item is accepted or not needed, and at least one item exists. */
export function isComplete(items: readonly { status: DocumentRequestItemStatus }[]): boolean {
  return items.length > 0 && items.every((i) => i.status === "accepted" || i.status === "not_needed");
}

// ---------------------------------------------------------------------------
// Request state
// ---------------------------------------------------------------------------

type RequestLike = { status: DocumentRequestStatus; expiresAt: Date };

/** The state to show: an open request whose link time has passed is expired even before the daily task runs. */
export function requestState(row: RequestLike, now: Date = new Date()): DocumentRequestStatus {
  return row.status === "open" && row.expiresAt.getTime() <= now.getTime() ? "expired" : row.status;
}

/** The person's link works: the request is open and not past its end. */
export function isLinkUsable(row: RequestLike, now: Date = new Date()): boolean {
  return requestState(row, now) === "open";
}

export function linkExpiry(now: Date, linkDays: number): Date {
  return new Date(now.getTime() + linkDays * 24 * 3600 * 1000);
}

type SendLike = { sentCount: number; firstSentAt: Date | null };

/** Which WhatsApp text staff send next: never sent → first; something to send again → again; otherwise a reminder. */
export function nextWhatsappKind(row: SendLike, items: readonly { status: DocumentRequestItemStatus }[]): WhatsappKind {
  if (row.sentCount === 0 && !row.firstSentAt) return "first";
  if (items.some((i) => i.status === "ask_again")) return "again";
  return "reminder";
}

type ReminderLike = RequestLike & { reminderCount: number; lastReminderAt: Date | null; lastSentAt: Date | null; lastUploadAt: Date | null; createdAt: Date };

/**
 * The start of the quiet period: the LATEST of the request itself, a WhatsApp send, a reminder and an upload (the
 * setting is "remind after days without an upload"). The SQL twin is `greatest(...)` in queries.ts and service.ts.
 */
export function lastActivityAt(row: Pick<ReminderLike, "lastReminderAt" | "lastSentAt" | "lastUploadAt" | "createdAt">): Date {
  return new Date(Math.max(row.createdAt.getTime(), row.lastSentAt?.getTime() ?? 0, row.lastReminderAt?.getTime() ?? 0, row.lastUploadAt?.getTime() ?? 0));
}

/**
 * A reminder is due: the link works for at least 12 more hours, something is still to send, fewer than
 * max_reminders were given, and nothing happened for reminder_days.
 */
export function reminderDue(row: ReminderLike, items: readonly { status: DocumentRequestItemStatus }[], settings: ReminderSettings, now: Date = new Date()): boolean {
  if (!isLinkUsable(row, now)) return false;
  if (row.expiresAt.getTime() <= now.getTime() + REMINDER_EXPIRY_MARGIN_HOURS * 3600 * 1000) return false;
  if (row.reminderCount >= Math.min(settings.maxReminders, MAX_REMINDER_COUNT)) return false;
  if (!items.some((i) => i.status === "needed" || i.status === "ask_again")) return false;
  return lastActivityAt(row).getTime() <= now.getTime() - settings.reminderDays * 24 * 3600 * 1000;
}

/** lastOpenedAt is worth writing (first open, or the last one is older than an hour). */
export function shouldRecordOpen(lastOpenedAt: Date | null, now: Date = new Date()): boolean {
  return !lastOpenedAt || now.getTime() - lastOpenedAt.getTime() >= OPEN_RECORD_MINUTES * 60 * 1000;
}

// ---------------------------------------------------------------------------
// Accepted files on a People Portal profile
// ---------------------------------------------------------------------------

/** The profile document type an accepted item becomes (licences and "other" keep the staff title). */
export const CANDIDATE_DOCUMENT_TYPE_FOR_KIND: Record<DocumentRequestItemKind, CandidateDocumentType> = {
  certificate: "education_certificate",
  licence: "other",
  experience_letter: "experience_letter",
  passport_cover: "passport",
  passport_first_page: "passport",
  passport_last_page: "passport",
  photo: "photo",
  medical_report: "medical",
  police_clearance: "police_clearance",
  other: "other",
};

/** First word of a name ("" when unknown). */
export function firstNameOf(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

