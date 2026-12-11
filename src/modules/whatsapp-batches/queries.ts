import "server-only";

import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, lte, ne, notExists, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { loadSiteContact } from "@/components/public/services/contact-data";
import { db } from "@/db";
import { bookingSlots, candidateProfiles, cvSubmissions, employerShortlists, requirementRequests, slotBookings, users, whatsappBatches, whatsappBatchRecipients } from "@/db/schema";
import type {
  WhatsappBatchExcluded,
  WhatsappBatchSource,
  WhatsappBatchStatus,
  WhatsappBatchValues,
  WhatsappLanguage,
  WhatsappOptOutReason,
  WhatsappOptOutScope,
  WhatsappRecipientStatus,
  WhatsappSkipReason,
  WhatsappTemplatePurpose,
} from "@/db/schema/whatsapp-messages";
import { absoluteUrl } from "@/lib/env";
import { maskPhone } from "@/lib/format";
import { venueNow } from "@/modules/bookings/rules";
import { BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { escapeLike } from "@/modules/candidates/profile-rules";
import { countryLabel } from "@/modules/family-contacts/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSettings } from "@/modules/settings";
import { addDays } from "@/modules/training/rules";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { assertCan } from "./guard";
import { stopLine } from "./i18n";
import { accountBlocks, e164Of, optOutsForHashes, phoneHashOf } from "./opt-outs";
import {
  BATCH_PAGE_SIZE,
  BATCH_PERMISSIONS,
  CV_HISTORY_LIMIT,
  clampSetting,
  dateText,
  LANGUAGE_VALUES,
  officeDayStart,
  officeShortDay,
  SETTING_BOUNDS,
  timeText,
  type BatchCounts,
  type FixedValues,
  type PersonFlags,
  type PersonKind,
  type TemplateRef,
  type WhatsappFrom,
} from "./rules";
import type { BatchListFilters } from "./schemas";
import { loadSource, resolvePeople, type SourceFacts } from "./sources";
import { listTemplates, type TemplateBodies } from "./templates";

/** The STOP line in every message language (for previews). */
export function stopLines(): Record<WhatsappLanguage, string> {
  return Object.fromEntries(LANGUAGE_VALUES.map((l) => [l, stopLine(l)])) as Record<WhatsappLanguage, string>;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type WhatsappSettings = { maxRecipients: number; dailyOpens: number; repeatGapDays: number; keepDays: number };

/** Settings, Recruitment, clamped to their bounds (the default when a stored value is not a number). */
export async function whatsappSettings(): Promise<WhatsappSettings> {
  const s = await getSettings(["whatsapp_batches.max_recipients", "whatsapp_batches.daily_opens_per_staff", "whatsapp_batches.repeat_gap_days", "whatsapp_batches.keep_days"]);
  return {
    maxRecipients: clampSetting(s["whatsapp_batches.max_recipients"], SETTING_BOUNDS.maxRecipients),
    dailyOpens: clampSetting(s["whatsapp_batches.daily_opens_per_staff"], SETTING_BOUNDS.dailyOpens),
    repeatGapDays: clampSetting(s["whatsapp_batches.repeat_gap_days"], SETTING_BOUNDS.repeatGapDays),
    keepDays: clampSetting(s["whatsapp_batches.keep_days"], SETTING_BOUNDS.keepDays),
  };
}

// ---------------------------------------------------------------------------
// Batch list
// ---------------------------------------------------------------------------

export type BatchListItem = {
  id: string;
  title: string;
  templateTitle: string;
  purpose: WhatsappTemplatePurpose;
  language: WhatsappLanguage;
  sourceKind: WhatsappBatchSource;
  sourceLabel: string;
  status: WhatsappBatchStatus;
  createdAt: Date;
  createdByName: string | null;
  closedAt: Date | null;
  counts: BatchCounts;
};

export type BatchList = { items: BatchListItem[]; total: number; page: number; pageCount: number; pageSize: number; tabCounts: Record<WhatsappBatchStatus, number> };

const EMPTY_COUNTS: BatchCounts = { toSend: 0, sent: 0, skipped: 0, opened: 0 };

/**
 * Batches of booking holders (made from a slot, or from such a batch) are left out of lists for staff without the
 * bookings permission: their queue and the "earlier batch" source refuse them (custom roles may lack it).
 */
function bookingBatchesHidden(ctx: StaffContext): SQL | undefined {
  if (staffCan(ctx, BOOKINGS_PERMISSION)) return undefined;
  return notExists(
    db
      .select({ id: whatsappBatchRecipients.id })
      .from(whatsappBatchRecipients)
      .where(and(eq(whatsappBatchRecipients.batchId, whatsappBatches.id), isNotNull(whatsappBatchRecipients.slotBookingId))),
  );
}

/** Recipient counts per batch: one grouped query. */
async function countsFor(batchIds: readonly string[]): Promise<Map<string, BatchCounts>> {
  const out = new Map<string, BatchCounts>();
  if (!batchIds.length) return out;
  const rows = await db
    .select({ batchId: whatsappBatchRecipients.batchId, status: whatsappBatchRecipients.status, value: count(), opened: count(whatsappBatchRecipients.openedAt) })
    .from(whatsappBatchRecipients)
    .where(inArray(whatsappBatchRecipients.batchId, [...batchIds]))
    .groupBy(whatsappBatchRecipients.batchId, whatsappBatchRecipients.status);
  for (const r of rows) {
    const c = { ...(out.get(r.batchId) ?? EMPTY_COUNTS) };
    if (r.status === "to_send") c.toSend = r.value;
    else if (r.status === "sent") c.sent = r.value;
    else c.skipped = r.value;
    c.opened += r.opened;
    out.set(r.batchId, c);
  }
  return out;
}

/** /admin/whatsapp: open or closed batches, newest first, with progress (candidates.manage + candidates.view). */
export async function listBatches(ctx: StaffContext, filters: BatchListFilters): Promise<BatchList> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const shown = and(filters.q ? ilike(whatsappBatches.title, `%${escapeLike(filters.q)}%`) : undefined, bookingBatchesHidden(ctx));
  const where = and(eq(whatsappBatches.status, filters.tab), shown);
  const offset = (filters.page - 1) * BATCH_PAGE_SIZE;
  const [rows, tabs] = await Promise.all([
    db
      .select({
        id: whatsappBatches.id,
        title: whatsappBatches.title,
        templateTitle: whatsappBatches.templateTitle,
        purpose: whatsappBatches.purpose,
        language: whatsappBatches.language,
        sourceKind: whatsappBatches.sourceKind,
        sourceLabel: whatsappBatches.sourceLabel,
        status: whatsappBatches.status,
        createdAt: whatsappBatches.createdAt,
        closedAt: whatsappBatches.closedAt,
        createdByName: users.displayName,
      })
      .from(whatsappBatches)
      .leftJoin(users, eq(users.id, whatsappBatches.createdByUserId))
      .where(where)
      .orderBy(desc(whatsappBatches.createdAt), desc(whatsappBatches.id))
      .limit(BATCH_PAGE_SIZE)
      .offset(offset),
    db.select({ status: whatsappBatches.status, value: count() }).from(whatsappBatches).where(shown).groupBy(whatsappBatches.status),
  ]);
  const counts = await countsFor(rows.map((r) => r.id));
  const tabCounts: Record<WhatsappBatchStatus, number> = { open: 0, closed: 0 };
  for (const t of tabs) tabCounts[t.status] = t.value;
  const total = tabCounts[filters.tab];
  return {
    items: rows.map((r) => ({ ...r, counts: counts.get(r.id) ?? EMPTY_COUNTS })),
    total,
    page: filters.page,
    pageSize: BATCH_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / BATCH_PAGE_SIZE)),
    tabCounts,
  };
}

// ---------------------------------------------------------------------------
// Queue page
// ---------------------------------------------------------------------------

export type QueueRow = {
  id: string;
  position: number;
  kind: PersonKind;
  name: string;
  trade: string | null;
  ref: string | null;
  phoneMasked: string;
  status: WhatsappRecipientStatus;
  skipReason: WhatsappSkipReason | null;
  openedAt: Date | null;
  openedByName: string | null;
  doneAt: Date | null;
  doneByName: string | null;
  /** Staff page of the person. */
  href: string | null;
};

export type BatchQueue = {
  id: string;
  title: string;
  templateRef: TemplateRef | null;
  templateTitle: string;
  purpose: WhatsappTemplatePurpose;
  language: WhatsappLanguage;
  body: string;
  sharedValues: WhatsappBatchValues;
  sourceKind: WhatsappBatchSource;
  sourceId: string | null;
  sourceLabel: string;
  excluded: WhatsappBatchExcluded;
  status: WhatsappBatchStatus;
  createdAt: Date;
  createdByName: string | null;
  closedAt: Date | null;
  closedByName: string | null;
  counts: BatchCounts;
  rows: QueueRow[];
};

const creator = alias(users, "whatsapp_batch_creator");
const closer = alias(users, "whatsapp_batch_closer");
const opener = alias(users, "whatsapp_recipient_opener");
const doer = alias(users, "whatsapp_recipient_doer");
const profileUser = alias(users, "whatsapp_recipient_profile_user");

/**
 * The queue page: the batch and every person in it, in queue order (masked numbers). Null when there is no such batch;
 * `forbidden` for a batch of booking holders without the bookings permission.
 */
export async function getBatchQueue(ctx: StaffContext, id: string): Promise<BatchQueue | null> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const [b] = await db
    .select({ b: whatsappBatches, createdByName: creator.displayName, closedByName: closer.displayName })
    .from(whatsappBatches)
    .leftJoin(creator, eq(creator.id, whatsappBatches.createdByUserId))
    .leftJoin(closer, eq(closer.id, whatsappBatches.closedByUserId))
    .where(eq(whatsappBatches.id, id))
    .limit(1);
  if (!b) return null;
  const rows = await db
    .select({
      r: whatsappBatchRecipients,
      cvName: cvSubmissions.name,
      cvCode: cvSubmissions.code,
      cvPhone: cvSubmissions.phone,
      cvTrade: cvSubmissions.tradeLabel,
      profileName: profileUser.displayName,
      profilePhone: profileUser.phone,
      profileTrade: sql<string | null>`coalesce(nullif(btrim(${candidateProfiles.currentJobTitle}), ''), ${candidateProfiles.preferredRoles}[1])`,
      bookingName: slotBookings.name,
      bookingCode: slotBookings.code,
      bookingPhone: slotBookings.phone,
      bookingTrade: slotBookings.trade,
      bookingSlotId: slotBookings.slotId,
      openedByName: opener.displayName,
      doneByName: doer.displayName,
    })
    .from(whatsappBatchRecipients)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, whatsappBatchRecipients.cvSubmissionId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.id, whatsappBatchRecipients.candidateId))
    .leftJoin(profileUser, eq(profileUser.id, candidateProfiles.userId))
    .leftJoin(slotBookings, eq(slotBookings.id, whatsappBatchRecipients.slotBookingId))
    .leftJoin(opener, eq(opener.id, whatsappBatchRecipients.openedByUserId))
    .leftJoin(doer, eq(doer.id, whatsappBatchRecipients.doneByUserId))
    .where(eq(whatsappBatchRecipients.batchId, id))
    .orderBy(asc(whatsappBatchRecipients.position));
  if (rows.some(({ r }) => r.slotBookingId)) assertCan(ctx, BOOKINGS_PERMISSION);
  const counts: BatchCounts = { ...EMPTY_COUNTS };
  const queue = rows.map(({ r, ...p }): QueueRow => {
    if (r.status === "to_send") counts.toSend += 1;
    else if (r.status === "sent") counts.sent += 1;
    else counts.skipped += 1;
    if (r.openedAt) counts.opened += 1;
    const kind: PersonKind = r.cvSubmissionId ? "cv" : r.candidateId ? "profile" : "booking";
    const person =
      kind === "cv"
        ? { name: p.cvName, ref: p.cvCode, phone: p.cvPhone, trade: p.cvTrade, href: `/admin/cv-submissions/${r.cvSubmissionId}` }
        : kind === "profile"
          ? { name: p.profileName, ref: null, phone: p.profilePhone, trade: p.profileTrade, href: `/admin/candidates/${r.candidateId}` }
          : { name: p.bookingName, ref: p.bookingCode, phone: p.bookingPhone, trade: p.bookingTrade, href: p.bookingSlotId ? `/admin/bookings/${p.bookingSlotId}` : null };
    return {
      id: r.id,
      position: r.position,
      kind,
      name: person.name ?? "Unknown",
      trade: person.trade ?? null,
      ref: person.ref ?? null,
      phoneMasked: maskPhone(person.phone),
      status: r.status,
      skipReason: r.skipReason,
      openedAt: r.openedAt,
      openedByName: p.openedByName,
      doneAt: r.doneAt,
      doneByName: p.doneByName,
      href: person.href,
    };
  });
  const batch = b.b;
  return {
    id: batch.id,
    title: batch.title,
    templateRef: batch.builtInKey ?? (batch.templateId ? `own:${batch.templateId}` : null),
    templateTitle: batch.templateTitle,
    purpose: batch.purpose,
    language: batch.language,
    body: batch.body,
    sharedValues: batch.sharedValues,
    sourceKind: batch.sourceKind,
    sourceId: batch.sourceId,
    sourceLabel: batch.sourceLabel,
    excluded: batch.excluded,
    status: batch.status,
    createdAt: batch.createdAt,
    createdByName: b.createdByName,
    closedAt: batch.closedAt,
    closedByName: b.closedByName,
    counts,
    rows: queue,
  };
}

/** Chats this staff member opened for the first time since the start of the office day, and the daily cap. */
export async function openedToday(ctx: StaffContext, now: Date = new Date()): Promise<{ count: number; cap: number }> {
  const [[row], settings] = await Promise.all([
    db
      .select({ value: count() })
      .from(whatsappBatchRecipients)
      .where(and(eq(whatsappBatchRecipients.openedByUserId, ctx.user.id), gte(whatsappBatchRecipients.openedAt, officeDayStart(now)))),
    whatsappSettings(),
  ]);
  return { count: row?.value ?? 0, cap: settings.dailyOpens };
}

/** Where the "source" link of a batch goes (null when the source has no page, or it is gone). */
export function sourceHref(kind: WhatsappBatchSource, id: string | null): string | null {
  if (!id) return kind === "returning" ? "/admin/returning-workers" : kind === "cv_filter" ? "/admin/cv-submissions" : null;
  switch (kind) {
    case "requirement":
      return `/admin/requirements/${id}/matches`;
    case "poster":
      return `/admin/requirements/posters/${id}/matches`;
    case "slot":
      return `/admin/bookings/${id}`;
    case "batch":
      return `/admin/whatsapp/${id}`;
    case "cv":
      return `/admin/cv-submissions/${id}`;
    default:
      return null;
  }
}

/** The shortlist page needs its requirement id: looked up only for shortlist batches. */
export async function shortlistSourceHref(id: string): Promise<string | null> {
  const [row] = await db.select({ requirementId: employerShortlists.requirementId }).from(employerShortlists).where(eq(employerShortlists.id, id)).limit(1);
  return row ? `/admin/requirements/${row.requirementId}/shortlists/${id}` : null;
}

// ---------------------------------------------------------------------------
// CV page card
// ---------------------------------------------------------------------------

export type CvWhatsappCard = {
  cvSubmissionId: string;
  hasPhone: boolean;
  phoneMasked: string;
  optOut: { id: string; scope: WhatsappOptOutScope; reason: WhatsappOptOutReason } | null;
  /** A People Portal account with this number turned WhatsApp off (consent or job alerts). */
  accountBlock: WhatsappOptOutScope | null;
  history: { batchId: string; title: string; templateTitle: string; language: WhatsappLanguage; doneAt: Date | null; doneByName: string | null; batchOpen: boolean }[];
  /** Sent messages to this number in total (the history shows the latest CV_HISTORY_LIMIT). */
  sentTotal: number;
  waiting: { batchId: string; title: string }[];
};

/** "WhatsApp messages" on the CV page: opt-out state and the contact history of the CV's number (by phone hash). */
export async function cvWhatsappCard(ctx: StaffContext, cvSubmissionId: string): Promise<CvWhatsappCard | null> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const [cv] = await db.select({ id: cvSubmissions.id, phone: cvSubmissions.phone }).from(cvSubmissions).where(eq(cvSubmissions.id, cvSubmissionId)).limit(1);
  if (!cv) return null;
  const e164 = e164Of(cv.phone);
  const hash = phoneHashOf(e164);
  const base: CvWhatsappCard = { cvSubmissionId: cv.id, hasPhone: Boolean(hash), phoneMasked: maskPhone(cv.phone), optOut: null, accountBlock: null, history: [], sentTotal: 0, waiting: [] };
  if (!hash || !e164) return base;
  const sentHere = and(eq(whatsappBatchRecipients.phoneHash, hash), eq(whatsappBatchRecipients.status, "sent"));
  const [list, accounts, history, [total], waiting] = await Promise.all([
    optOutsForHashes([hash]),
    accountBlocks({ userIds: [], phones: [e164] }),
    db
      .select({
        batchId: whatsappBatches.id,
        title: whatsappBatches.title,
        templateTitle: whatsappBatches.templateTitle,
        language: whatsappBatches.language,
        status: whatsappBatches.status,
        doneAt: whatsappBatchRecipients.doneAt,
        doneByName: users.displayName,
      })
      .from(whatsappBatchRecipients)
      .innerJoin(whatsappBatches, eq(whatsappBatches.id, whatsappBatchRecipients.batchId))
      .leftJoin(users, eq(users.id, whatsappBatchRecipients.doneByUserId))
      .where(sentHere)
      .orderBy(desc(whatsappBatchRecipients.doneAt))
      .limit(CV_HISTORY_LIMIT),
    db.select({ value: count() }).from(whatsappBatchRecipients).where(sentHere),
    db
      .selectDistinct({ batchId: whatsappBatches.id, title: whatsappBatches.title })
      .from(whatsappBatchRecipients)
      .innerJoin(whatsappBatches, eq(whatsappBatches.id, whatsappBatchRecipients.batchId))
      .where(and(eq(whatsappBatchRecipients.phoneHash, hash), eq(whatsappBatchRecipients.status, "to_send"), eq(whatsappBatches.status, "open")))
      .limit(10),
  ]);
  return {
    ...base,
    optOut: list.get(hash) ?? null,
    accountBlock: accounts.byPhone.get(e164) ?? null,
    history: history.map((h) => ({ batchId: h.batchId, title: h.title, templateTitle: h.templateTitle, language: h.language, doneAt: h.doneAt, doneByName: h.doneByName, batchOpen: h.status === "open" })),
    sentTotal: total?.value ?? 0,
    waiting,
  };
}

// ---------------------------------------------------------------------------
// New batch page
// ---------------------------------------------------------------------------

export type NewBatchPerson = {
  key: string;
  kind: PersonKind;
  name: string;
  firstName: string;
  trade: string | null;
  ref: string | null;
  phoneMasked: string;
  href: string | null;
  flags: PersonFlags;
};

export type NewBatchTemplate = { ref: TemplateRef; title: string; purpose: WhatsappTemplatePurpose; standard: boolean; bodies: TemplateBodies };

export type NewBatchData = {
  from: WhatsappFrom;
  source: { kind: WhatsappBatchSource; label: string; short: string; href: string | null; capped: boolean };
  /** Shared values prefilled from the source, per message language. */
  prefill: Record<WhatsappLanguage, WhatsappBatchValues>;
  templates: NewBatchTemplate[];
  people: NewBatchPerson[];
  maxRecipients: number;
  repeatGapDays: number;
  /** Real fixed values for the preview (office phone; the status page for people who sent a CV). */
  fixed: FixedValues;
  /** Entry passes are on (bookings get {pass_link}). */
  passLinks: boolean;
  /** "12 Dec" for the default title. */
  today: string;
  /** The template the form starts with (one that is offered), or null. */
  suggestedTemplate: TemplateRef | null;
  /** The fixed STOP line of job alerts, per language. */
  stopLines: Record<WhatsappLanguage, string>;
  /** The employer watch banner (requirement-linked sources). */
  requirementId: string | null;
};

function prefillFor(facts: SourceFacts): Record<WhatsappLanguage, WhatsappBatchValues> {
  return Object.fromEntries(
    LANGUAGE_VALUES.map((language) => {
      const values: WhatsappBatchValues = {};
      if (facts.title) values.job = facts.title;
      const country = countryLabel(facts.countryCode, facts.countryName, language);
      if (country) values.country = country;
      if (facts.dateIso) values.date = dateText(facts.dateIso, language) || undefined;
      if (facts.startTime) values.time = timeText(facts.startTime, language) || undefined;
      if (facts.venue) values.venue = facts.venue;
      if (facts.link) values.link = facts.link;
      const earlier = facts.earlier?.language === language ? facts.earlier.values : {};
      return [language, Object.fromEntries(Object.entries({ ...values, ...earlier }).filter(([, v]) => Boolean(v)))];
    }),
  ) as Record<WhatsappLanguage, WhatsappBatchValues>;
}

/** Everything the new-batch form needs, or null when the source does not exist. Numbers stay masked. */
export async function newBatchPageData(ctx: StaffContext, from: WhatsappFrom): Promise<NewBatchData | null> {
  const source = await loadSource(ctx, from);
  if (!source) return null;
  const settings = await whatsappSettings();
  const [templates, people, contact, on] = await Promise.all([
    listTemplates(ctx, { activeOnly: true }),
    resolvePeople(source.people, { repeatGapDays: settings.repeatGapDays }),
    loadSiteContact(),
    enabledFeatures(),
  ]);
  return {
    from,
    source: { kind: from.kind, label: source.label, short: source.short, href: source.href, capped: source.capped },
    prefill: prefillFor(source.facts),
    templates: templates.map((t) => ({ ref: t.ref, title: t.title, purpose: t.purpose, standard: t.standard, bodies: t.bodies })),
    people: people.map((p) => ({ key: p.key, kind: p.kind, name: p.name, firstName: p.firstName, trade: p.trade, ref: p.ref, phoneMasked: p.phoneMasked, href: p.href, flags: p.flags })),
    maxRecipients: settings.maxRecipients,
    repeatGapDays: settings.repeatGapDays,
    fixed: { office_phone: contact.contact.whatsapp.display, ...(on.has("site.cv_status") ? { status_link: absoluteUrl("/status") } : {}) },
    passLinks: on.has("ops.qr_checkin"),
    today: officeShortDay(),
    suggestedTemplate: templates.find((t) => t.ref === source.facts.suggestedTemplate)?.ref ?? templates[0]?.ref ?? null,
    stopLines: stopLines(),
    requirementId: source.facts.requirementId,
  };
}

// ---------------------------------------------------------------------------
// Source picker (new batch without ?from)
// ---------------------------------------------------------------------------

export type PickerOptions = {
  requirements: { value: string; label: string }[] | null;
  slots: { value: string; label: string }[] | null;
  batches: { value: string; label: string }[];
  returningOn: boolean;
};

const OPEN_REQUIREMENTS = ["approved", "sourcing", "in_progress", "partially_filled"] as const;
/** Upcoming slots offered on the picker: the next 60 days. */
const PICKER_SLOT_DAYS = 60;

/** Choices for starting a batch on the new-batch page: each list only with the permission its source needs. */
export async function pickerOptions(ctx: StaffContext): Promise<PickerOptions> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const on = await enabledFeatures();
  const today = venueNow().date;
  const until = addDays(today, PICKER_SLOT_DAYS);
  const [requirements, slots, batches] = await Promise.all([
    ctx.permissions.has("requirements.view")
      ? db
          .select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title })
          .from(requirementRequests)
          .where(inArray(requirementRequests.status, [...OPEN_REQUIREMENTS]))
          .orderBy(desc(requirementRequests.createdAt))
          .limit(50)
      : null,
    ctx.permissions.has(BOOKINGS_PERMISSION)
      ? db
          .select({ id: bookingSlots.id, code: bookingSlots.code, title: bookingSlots.title, date: bookingSlots.date, startTime: bookingSlots.startTime })
          .from(bookingSlots)
          .where(and(gte(bookingSlots.date, today), lte(bookingSlots.date, until), ne(bookingSlots.status, "cancelled")))
          .orderBy(asc(bookingSlots.date), asc(bookingSlots.startTime))
          .limit(100)
      : null,
    db
      .select({ id: whatsappBatches.id, title: whatsappBatches.title, createdAt: whatsappBatches.createdAt })
      .from(whatsappBatches)
      .where(bookingBatchesHidden(ctx))
      .orderBy(desc(whatsappBatches.createdAt))
      .limit(30),
  ]);
  return {
    requirements: requirements?.map((r) => ({ value: r.id, label: `${r.code} · ${r.title}` })) ?? null,
    slots: slots?.map((s) => ({ value: s.id, label: `${s.date} ${s.startTime} · ${s.title} (${s.code})` })) ?? null,
    batches: batches.map((b) => ({ value: b.id, label: b.title })),
    returningOn: on.has("ops.returning_workers"),
  };
}
