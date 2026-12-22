/**
 * Print centre registry (pure, client-safe): the sections of /admin/print and every paper it links to. The print centre
 * never makes a paper itself: each paper is made by its own page or route, which keeps its own switch, permission,
 * two-factor check, rate limit and logging. The features and permissions below are copied from those routes, so the
 * hub never shows a link that would answer 403 or 404 (`available` mirrors each route's "nothing to print" rule).
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { BookingSlotKind } from "@/db/schema/bookings";
import type { IssuedDocumentKind } from "@/db/schema/issued-documents";
import { BOOKINGS_ADMIN_PATH, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { SCORES_FEATURES, SCORES_PERMISSION, scoresPrintPath } from "@/modules/interview-scores/constants";
import { OWNER_REPORT_PDF_PATH, OWNER_REPORT_PERMISSION } from "@/modules/owner-report/schemas";
import { reportHref } from "@/modules/owner-report/periods";
import { addDays } from "@/modules/training/rules";
import { MAX_TIMETABLE_DAYS } from "@/modules/training/timetable";
import { QUEUE_ADMIN_PATH, QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";

export const PRINT_CENTRE_PATH = "/admin/print";
/** Rows listed per section (more: narrow the dates or search). */
export const PRINT_ROWS_MAX = 100;

export const PRINT_SECTION_KEYS = ["day_papers", "training_papers", "posters", "letters", "reports"] as const;
export type PrintSectionKey = (typeof PRINT_SECTION_KEYS)[number];

export type PrintSection = { key: PrintSectionKey; feature: FeatureKey; title: string; description: string };

export const PRINT_SECTIONS = [
  {
    key: "day_papers",
    feature: "print.day_papers",
    title: "Interview and trade test days",
    description: "Booking lists, day badges, candidate packs and score sheets for each test, training or interview date in the range.",
  },
  {
    key: "training_papers",
    feature: "print.training_papers",
    title: "Training batches",
    description: "Attendance sheets (filled or blank) for the dates in the range, and certificates of attendance, for batches running in the range.",
  },
  {
    key: "posters",
    feature: "print.posters",
    title: "Posters",
    description: "Door posters of open token queues in the range, job cards of live requirement posters (every live poster, whatever the dates) and office posters.",
  },
  {
    key: "letters",
    feature: "print.letters",
    title: "Certificates and letters",
    description: "Every approved certificate and letter of one kind in one PDF (the search also finds a name, code or course). Dates do not apply.",
  },
  {
    key: "reports",
    feature: "print.reports",
    title: "Reports",
    description: "The owner report as a PDF for each week and month in the range (up to today).",
  },
] as const satisfies readonly PrintSection[];

/** The filters every link is built from (already validated, India dates). */
export type PrintFilters = { section: PrintSectionKey | null; from: string; to: string; q: string | null; documentKind: IssuedDocumentKind | null };

// Rows carry codes, titles and dates only: never a candidate's name or contact details.
export type PrintSlotRow = { id: string; code: string; title: string; kind: BookingSlotKind; date: string; startTime: string; cancelled: boolean; booked: number; hasScoreSheet: boolean };
export type PrintBatchRow = { id: string; code: string; title: string; courseTitle: string; startsOn: string; endsOn: string | null; approvedCertificates: number };
export type PrintQueueDayRow = { id: string; date: string; title: string | null; venue: string; doorOpen: boolean };
export type PrintPosterRow = { id: string; slug: string; title: string; publishedOn: string | null };
export type PrintDocumentKindRow = { kind: IssuedDocumentKind; label: string; approved: number };
export type PrintPeriodRow = { period: "week" | "month"; start: string; label: string; soFar: boolean };
/** Facts the one-off papers need (filled only when that paper is shown). */
export type PrintSingleContext = { googleReviewLinkSaved: boolean };

type RowByKind = {
  per_slot: PrintSlotRow;
  per_batch: PrintBatchRow;
  per_queue_day: PrintQueueDayRow;
  per_poster: PrintPosterRow;
  per_document_kind: PrintDocumentKindRow;
  per_period: PrintPeriodRow;
  single: PrintSingleContext;
};
export type PrintItemKind = keyof RowByKind;

type ItemOf<K extends PrintItemKind> = {
  id: string;
  kind: K;
  section: PrintSectionKey;
  /** The button text ("Print booking list"); each row adds its code for screen readers. */
  label: string;
  description: string;
  /** Every switch the paper's own route needs (parents are applied by enabledFeatures). */
  features: readonly FeatureKey[];
  permissions: readonly PlatformPermission[];
  /** "any": one of the permissions is enough (default: all of them). */
  permissionMode?: "all" | "any";
  /** False when the route would answer "nothing to print" (404) for this row. */
  available?: (row: RowByKind[K]) => boolean;
  href: (row: RowByKind[K], filters: PrintFilters) => string;
  /** A link to a page where the paper is made (not the paper itself). */
  page?: boolean;
};

export type PrintItem = { [K in PrintItemKind]: ItemOf<K> }[PrintItemKind];
export type PrintItemFor<K extends PrintItemKind> = ItemOf<K>;
export type PrintRowFor<K extends PrintItemKind> = RowByKind[K];

const bookedAndOpen = (row: PrintSlotRow) => !row.cancelled && row.booked > 0;
const scoreDay = (row: PrintSlotRow) => row.kind === "interview" && row.hasScoreSheet;

/** The attendance sheet route prints at most MAX_TIMETABLE_DAYS days: the batch's days inside the range, capped. */
export function sheetWindow(row: Pick<PrintBatchRow, "startsOn" | "endsOn">, filters: Pick<PrintFilters, "from" | "to">): { from: string; to: string } {
  const from = row.startsOn > filters.from ? row.startsOn : filters.from;
  const ends = row.endsOn && row.endsOn < filters.to ? row.endsOn : filters.to;
  const cap = addDays(from, MAX_TIMETABLE_DAYS - 1);
  const to = ends < from ? from : ends > cap ? cap : ends;
  return { from, to };
}

function sheetHref(row: PrintBatchRow, filters: PrintFilters, blank: boolean): string {
  const { from, to } = sheetWindow(row, filters);
  return `/admin/training/batches/${row.id}/attendance-sheet?from=${from}&to=${to}${blank ? "&blank=1" : ""}`;
}

/** The candidate pack route's permissions (CANDIDATE_PACK_PERMISSIONS in the server-only bookings pack module). */
const PACK_PERMISSIONS = [BOOKINGS_PERMISSION, "candidates.view", "candidates.view_documents"] as const satisfies readonly PlatformPermission[];

export const PRINT_ITEMS: readonly PrintItem[] = [
  // Day papers --------------------------------------------------------------------------------------------------------
  {
    id: "booking_list",
    kind: "per_slot",
    section: "day_papers",
    label: "Print booking list",
    description: "Everyone booked on the date with a signature column.",
    features: [],
    permissions: [BOOKINGS_PERMISSION],
    href: (row) => `${BOOKINGS_ADMIN_PATH}/${row.id}/print`,
  },
  {
    id: "day_badges",
    kind: "per_slot",
    section: "day_papers",
    label: "Print day badges",
    description: "An A4 sheet of badges with check-in QR codes for everyone still booked.",
    features: ["ops.day_badges"],
    permissions: [BOOKINGS_PERMISSION],
    available: bookedAndOpen,
    href: (row) => `${BOOKINGS_ADMIN_PATH}/${row.id}/badges`,
  },
  {
    id: "candidate_pack",
    kind: "per_slot",
    section: "day_papers",
    label: "Print candidate pack",
    description: "Everyone's CV and documents in one PDF for the panel.",
    features: ["ops.interview_packs"],
    permissions: PACK_PERMISSIONS,
    available: bookedAndOpen,
    href: (row) => `${BOOKINGS_ADMIN_PATH}/${row.id}/pack`,
  },
  {
    id: "score_sheets_blank",
    kind: "per_slot",
    section: "day_papers",
    label: "Print blank score sheets",
    description: "Score sheets for the interview panel to fill in by hand.",
    features: SCORES_FEATURES,
    permissions: [SCORES_PERMISSION],
    available: scoreDay,
    href: (row) => scoresPrintPath(row.id, true),
  },
  {
    id: "score_sheets_filled",
    kind: "per_slot",
    section: "day_papers",
    label: "Print filled score sheets",
    description: "Score sheets with the scores saved so far.",
    features: SCORES_FEATURES,
    permissions: [SCORES_PERMISSION],
    available: scoreDay,
    href: (row) => scoresPrintPath(row.id, false),
  },
  {
    id: "campus_drive_sheets",
    kind: "single",
    section: "day_papers",
    label: "Open campus drives",
    description: "Sign-in sheets of campus drives are printed from each drive.",
    features: ["ops.campus_drives"],
    permissions: ["training.view"],
    page: true,
    href: () => "/admin/campus-drives",
  },
  // Training papers ---------------------------------------------------------------------------------------------------
  {
    id: "attendance_sheet",
    kind: "per_batch",
    section: "training_papers",
    label: "Print attendance sheet",
    description: "The register for the batch's days in the range (at most 62 days), with marks saved so far.",
    features: ["training.batch_attendance"],
    permissions: ["training.view", "training.manage"],
    permissionMode: "any",
    href: (row, filters) => sheetHref(row, filters, false),
  },
  {
    id: "attendance_sheet_blank",
    kind: "per_batch",
    section: "training_papers",
    label: "Print blank attendance sheet",
    description: "The same register with empty boxes, to mark by hand.",
    features: ["training.batch_attendance"],
    permissions: ["training.view", "training.manage"],
    permissionMode: "any",
    href: (row, filters) => sheetHref(row, filters, true),
  },
  {
    id: "attendance_certificates",
    kind: "per_batch",
    section: "training_papers",
    label: "Print certificates of attendance",
    description: "Every approved certificate of attendance of the batch in one PDF.",
    features: ["training.batch_attendance", "documents.enabled"],
    permissions: ["training.certificates"],
    available: (row) => row.approvedCertificates > 0,
    href: (row) => `/admin/training/batches/${row.id}/attendance-certificates`,
  },
  // Posters -----------------------------------------------------------------------------------------------------------
  {
    id: "queue_door_poster",
    kind: "per_queue_day",
    section: "posters",
    label: "Print door poster",
    description: "The token queue's door QR poster (only while the door QR is on).",
    features: ["ops.walkin_queue", "ops.walkin_queue_self_service"],
    permissions: [QUEUE_PERMISSION],
    available: (row) => row.doorOpen,
    href: (row) => `${QUEUE_ADMIN_PATH}/${row.id}/poster`,
  },
  {
    id: "job_cards",
    kind: "per_poster",
    section: "posters",
    label: "Open job cards",
    description: "Pictures of the requirement to print or share.",
    features: ["site.requirements", "social.job_cards"],
    permissions: ["content.view"],
    page: true,
    href: (row) => `/admin/requirements/posters/${row.id}/cards`,
  },
  {
    id: "requirement_posters",
    kind: "single",
    section: "posters",
    label: "Open requirement posters",
    description: "Every requirement poster, live or not.",
    features: ["site.requirements"],
    permissions: ["content.view"],
    page: true,
    href: () => "/admin/requirements/posters",
  },
  {
    id: "google_review_poster",
    kind: "single",
    section: "posters",
    label: "Print Google review poster",
    description: "An A4 poster with the QR code of your Google review link.",
    features: [],
    permissions: ["candidates.manage"],
    available: (ctx) => ctx.googleReviewLinkSaved,
    href: () => "/admin/reviews/google/poster",
  },
  {
    id: "qr_campaign_posters",
    kind: "single",
    section: "posters",
    label: "Open QR campaigns",
    description: "Each campaign's QR poster is printed from its own page.",
    features: ["ops.qr_campaigns_poster"],
    permissions: ["content.view"],
    page: true,
    href: () => "/admin/campaigns",
  },
  // Certificates and letters ------------------------------------------------------------------------------------------
  {
    id: "documents_bulk",
    kind: "per_document_kind",
    section: "letters",
    label: "Print all approved",
    description: "Approved documents of this kind in one PDF (the first 100).",
    features: ["documents.enabled", "documents.bulk_print"],
    permissions: ["training.certificates"],
    available: (row) => row.approved > 0,
    href: (row, filters) => `/admin/documents/print?${new URLSearchParams({ kind: row.kind, ...(filters.q ? { q: filters.q } : {}) }).toString()}`,
  },
  // Reports -----------------------------------------------------------------------------------------------------------
  {
    id: "owner_report",
    kind: "per_period",
    section: "reports",
    label: "Print report",
    description: "Counts and per-currency sums only, no personal data.",
    features: ["reports.owner_weekly"],
    permissions: [OWNER_REPORT_PERMISSION],
    href: (row) => reportHref(OWNER_REPORT_PDF_PATH, row.period, row.start),
  },
];

/** The items of one kind out of a list (typed for their rows). */
export function itemsOfKind<K extends PrintItemKind>(items: readonly PrintItem[], kind: K): PrintItemFor<K>[] {
  // The kind is the union's discriminant, so the filtered items are exactly ItemOf<K> (TS cannot narrow a generic K).
  return items.filter((item) => item.kind === kind) as unknown as PrintItemFor<K>[];
}

/** The papers of a row that its route would print (switches and permissions are checked before, on the server). */
export function availableFor<K extends PrintItemKind>(items: readonly PrintItemFor<K>[], row: RowByKind[K]): PrintItemFor<K>[] {
  return items.filter((item) => !item.available || item.available(row));
}
