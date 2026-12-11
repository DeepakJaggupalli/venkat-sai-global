import "server-only";

import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import {
  bookingSlots,
  candidateProfiles,
  countries,
  cvSubmissions,
  employerShortlistItems,
  employerShortlists,
  jobCategories,
  requirementRequests,
  slotBookings,
  users,
  whatsappBatches,
  whatsappBatchRecipients,
} from "@/db/schema";
import type { SlotBookingStatus } from "@/db/schema/bookings";
import type { WhatsappBatchValues, WhatsappLanguage, WhatsappOptOutScope } from "@/db/schema/whatsapp-messages";
import { maskPhone } from "@/lib/format";
import { BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { SHORTLIST_FEATURE, VIEW_PERMISSIONS as SHORTLIST_VIEW_PERMISSIONS } from "@/modules/employer-shortlists/constants";
import type { StaffContext } from "@/modules/identity/authz";
import { CV_SUBMISSION_SOURCE_LABELS, CV_SUBMISSION_STATUS_LABELS, cvSubmissionFiltersSchema } from "@/modules/operations/cv-submission-schemas";
import { getCvRequirementTitle, listCvSubmissionIdsForFilters } from "@/modules/operations/cv-submissions";
import { findMatches, getMatchCriteria } from "@/modules/operations/cv-matching";
import { listReturningWorkers, withReturningOrder } from "@/modules/returning-workers/queries";
import { featureOn } from "@/modules/settings/feature-gate";

import { assertCan } from "./guard";
import { accountBlocks, e164Of, optOutsForHashes, phoneHashOf, widerScope } from "./opt-outs";
import { BATCH_PERMISSIONS, batchPath, firstNameOf, HARD_MAX_RECIPIENTS, personKey, templateRefOf, type CvFilterParams, type PersonFlags, type PersonKind, type TemplateRef, type WhatsappFrom } from "./rules";

/**
 * Where the people of a batch come from, and what we know about each of them. Phone numbers are read here and in
 * service.ts only; everything that leaves this file for a page carries the masked number.
 */

export type PersonRef = { kind: PersonKind; id: string };

export type SourceFacts = {
  /** The job or requirement title (prefills {job}). */
  title: string | null;
  countryCode: string | null;
  countryName: string | null;
  /** Calendar day and "HH:MM" of a slot (prefill {date} and {time} in the message language). */
  dateIso: string | null;
  startTime: string | null;
  venue: string | null;
  /** A public page on our website (prefills {link}). */
  link: string | null;
  /** The requirement behind the source (employer watch banner). */
  requirementId: string | null;
  /** An earlier batch: its shared values, reused when the new batch has the same language. */
  earlier: { language: WhatsappLanguage; values: WhatsappBatchValues } | null;
  /** The template that usually fits this source (the form starts with it when it is offered). */
  suggestedTemplate: TemplateRef | null;
};

export type LoadedSource = {
  from: WhatsappFrom;
  /**
   * Stored as the batch's source label (no names or numbers). Pages show it after the source kind ("Poster matches:
   * …"), so it names the source itself without repeating the kind.
   */
  label: string;
  /** For the default batch title. */
  short: string;
  /** Staff page of the source. */
  href: string | null;
  facts: SourceFacts;
  /** In source order, at most HARD_MAX_RECIPIENTS. */
  people: PersonRef[];
  /** The source had more people than we list. */
  capped: boolean;
};

const NO_FACTS: SourceFacts = {
  title: null,
  countryCode: null,
  countryName: null,
  dateIso: null,
  startTime: null,
  venue: null,
  link: null,
  requirementId: null,
  earlier: null,
  suggestedTemplate: null,
};

function capPeople(people: PersonRef[], alreadyCapped = false): { people: PersonRef[]; capped: boolean } {
  return { people: people.slice(0, HARD_MAX_RECIPIENTS), capped: alreadyCapped || people.length > HARD_MAX_RECIPIENTS };
}

function shorten(text: string, max = 40): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

async function countryName(code: string | null | undefined, tx: DbOrTx = db): Promise<string | null> {
  if (!code) return null;
  const [row] = await tx.select({ name: countries.name }).from(countries).where(eq(countries.code, code)).limit(1);
  return row?.name ?? null;
}

const OPEN_BOOKING: SlotBookingStatus[] = ["booked"];
const ALL_BOOKINGS: SlotBookingStatus[] = ["booked", "attended", "no_show"];

/** Applicants list filters in words, without the search text (it may be a name or digits of a number). */
async function describeCvFilters(ctx: StaffContext, filters: CvFilterParams): Promise<string> {
  const parsed = cvSubmissionFiltersSchema.parse(filters);
  const parts: string[] = [];
  if (parsed.trade) {
    const [row] = await db.select({ name: jobCategories.name }).from(jobCategories).where(eq(jobCategories.id, parsed.trade)).limit(1);
    parts.push(row?.name ?? "one trade");
  }
  if (parsed.status) parts.push(`${CV_SUBMISSION_STATUS_LABELS[parsed.status]} stage`);
  if (parsed.country) parts.push(`wants ${(await countryName(parsed.country)) ?? parsed.country}`);
  if (parsed.requirement) parts.push(`applied for ${(await getCvRequirementTitle(ctx, parsed.requirement)) ?? "a requirement"}`);
  if (parsed.source) parts.push(CV_SUBMISSION_SOURCE_LABELS[parsed.source]);
  if (parsed.cv) parts.push(parsed.cv === "yes" ? "with a CV" : "without a CV");
  if (parsed.expiring) parts.push("passport expiring");
  if (parsed.q) parts.push("with a search");
  return parts.join(", ");
}

/**
 * The people and facts of a source, or null when it does not exist or its switch is off (shortlists, returning
 * workers). Each source needs its own page's permission (requirements.view or content.view for matches, the shortlist
 * and booking permissions, candidates.view for Applicants and CVs); booking holders need the bookings permission
 * however they are reached, so an earlier batch of them needs it too. Without it the service throws `forbidden`,
 * which pages show as not found.
 */
export async function loadSource(ctx: StaffContext, from: WhatsappFrom): Promise<LoadedSource | null> {
  assertCan(ctx, BATCH_PERMISSIONS);
  switch (from.kind) {
    case "requirement":
    case "poster": {
      const criteria = await getMatchCriteria(ctx, { kind: from.kind, id: from.id });
      if (!criteria) return null;
      const result = await findMatches(ctx, criteria);
      const ordered = await withReturningOrder(ctx, result.items);
      const { people, capped } = capPeople(
        ordered.items.map((m) => ({ kind: m.kind, id: m.id })),
        result.capped,
      );
      return {
        from,
        label: shorten([criteria.code, criteria.title].filter(Boolean).join(" · "), 160),
        short: shorten(criteria.code ?? criteria.title),
        href: criteria.adminHref,
        facts: {
          ...NO_FACTS,
          title: criteria.title,
          countryCode: criteria.countryCode,
          countryName: criteria.countryName,
          link: criteria.publicUrl,
          requirementId: from.kind === "requirement" ? from.id : null,
          suggestedTemplate: "job_alert",
        },
        people,
        capped,
      };
    }
    case "shortlist": {
      if (!(await featureOn(SHORTLIST_FEATURE))) return null;
      assertCan(ctx, SHORTLIST_VIEW_PERMISSIONS);
      const [s] = await db
        .select({
          id: employerShortlists.id,
          code: employerShortlists.code,
          title: employerShortlists.title,
          requirementId: employerShortlists.requirementId,
          requirementTitle: requirementRequests.title,
          countryCode: requirementRequests.countryCode,
          countryName: countries.name,
        })
        .from(employerShortlists)
        .innerJoin(requirementRequests, eq(requirementRequests.id, employerShortlists.requirementId))
        .leftJoin(countries, eq(countries.code, requirementRequests.countryCode))
        .where(eq(employerShortlists.id, from.id))
        .limit(1);
      if (!s) return null;
      const items = await db
        .select({ cvId: employerShortlistItems.cvSubmissionId, candidateId: employerShortlistItems.candidateId })
        .from(employerShortlistItems)
        .where(and(eq(employerShortlistItems.shortlistId, s.id), from.decision === "interview" ? eq(employerShortlistItems.decision, "interview") : undefined))
        .orderBy(asc(employerShortlistItems.number));
      const { people, capped } = capPeople(items.flatMap((i): PersonRef[] => (i.cvId ? [{ kind: "cv", id: i.cvId }] : i.candidateId ? [{ kind: "profile", id: i.candidateId }] : [])));
      return {
        from,
        label: shorten(`${s.code} · ${s.title}${from.decision === "interview" ? " (marked Interview)" : ""}`, 160),
        short: s.code,
        href: `/admin/requirements/${s.requirementId}/shortlists/${s.id}`,
        facts: { ...NO_FACTS, title: s.requirementTitle, countryCode: s.countryCode, countryName: s.countryName, requirementId: s.requirementId, suggestedTemplate: "interview_invite" },
        people,
        capped,
      };
    }
    case "slot": {
      assertCan(ctx, BOOKINGS_PERMISSION);
      const [slot] = await db
        .select({
          id: bookingSlots.id,
          code: bookingSlots.code,
          kind: bookingSlots.kind,
          title: bookingSlots.title,
          date: bookingSlots.date,
          startTime: bookingSlots.startTime,
          venue: bookingSlots.venue,
          countryCode: bookingSlots.countryCode,
          countryName: countries.name,
          requirementId: bookingSlots.requirementId,
        })
        .from(bookingSlots)
        .leftJoin(countries, eq(countries.code, bookingSlots.countryCode))
        .where(eq(bookingSlots.id, from.id))
        .limit(1);
      if (!slot) return null;
      const rows = await db
        .select({ id: slotBookings.id })
        .from(slotBookings)
        .where(and(eq(slotBookings.slotId, slot.id), inArray(slotBookings.status, from.all ? ALL_BOOKINGS : OPEN_BOOKING)))
        .orderBy(asc(slotBookings.createdAt), asc(slotBookings.id));
      const { people, capped } = capPeople(rows.map((r) => ({ kind: "booking", id: r.id })));
      return {
        from,
        label: shorten(`${slot.code} · ${slot.title} (${slot.date})${from.all ? ", everyone who booked" : ""}`, 160),
        short: slot.code,
        href: `/admin/bookings/${slot.id}`,
        facts: {
          ...NO_FACTS,
          title: slot.title,
          countryCode: slot.countryCode,
          countryName: slot.countryName,
          dateIso: slot.date,
          startTime: slot.startTime,
          venue: slot.venue,
          requirementId: slot.requirementId,
          suggestedTemplate: slot.kind === "interview" ? "interview_invite" : "trade_test_reminder",
        },
        people,
        capped,
      };
    }
    case "returning": {
      if (!(await featureOn("ops.returning_workers"))) return null;
      const rows = await listReturningWorkers(ctx, { tab: "available", country: from.country });
      const name = await countryName(from.country);
      const { people, capped } = capPeople(rows.map((r) => ({ kind: "cv", id: r.cv.id })));
      return {
        from,
        label: from.country ? `Wanting ${name ?? from.country}` : "All countries",
        short: "Returning workers",
        href: `/admin/returning-workers?tab=available${from.country ? `&country=${from.country}` : ""}`,
        facts: { ...NO_FACTS, countryCode: from.country ?? null, countryName: name, suggestedTemplate: "job_alert" },
        people,
        capped,
      };
    }
    case "cv_filter": {
      const filters = cvSubmissionFiltersSchema.parse(from.filters);
      const { ids, total } = await listCvSubmissionIdsForFilters(ctx, filters, HARD_MAX_RECIPIENTS);
      const words = await describeCvFilters(ctx, from.filters);
      return {
        from,
        label: shorten(words || "Filtered list", 160),
        short: "Applicants",
        href: `/admin/cv-submissions?${new URLSearchParams(Object.entries(from.filters) as [string, string][]).toString()}`,
        facts: { ...NO_FACTS, countryCode: filters.country ?? null, countryName: await countryName(filters.country), suggestedTemplate: "job_alert" },
        people: ids.map((id) => ({ kind: "cv", id })),
        capped: total > ids.length,
      };
    }
    case "batch": {
      const [b] = await db
        .select({
          id: whatsappBatches.id,
          title: whatsappBatches.title,
          language: whatsappBatches.language,
          values: whatsappBatches.sharedValues,
          builtInKey: whatsappBatches.builtInKey,
          templateId: whatsappBatches.templateId,
        })
        .from(whatsappBatches)
        .where(eq(whatsappBatches.id, from.id))
        .limit(1);
      if (!b) return null;
      const rows = await db
        .select({ cvId: whatsappBatchRecipients.cvSubmissionId, candidateId: whatsappBatchRecipients.candidateId, bookingId: whatsappBatchRecipients.slotBookingId })
        .from(whatsappBatchRecipients)
        .where(and(eq(whatsappBatchRecipients.batchId, b.id), from.all ? undefined : eq(whatsappBatchRecipients.status, "sent")))
        .orderBy(asc(whatsappBatchRecipients.position));
      if (rows.some((r) => r.bookingId)) assertCan(ctx, BOOKINGS_PERMISSION);
      const { people, capped } = capPeople(
        rows.flatMap((r): PersonRef[] => (r.cvId ? [{ kind: "cv", id: r.cvId }] : r.candidateId ? [{ kind: "profile", id: r.candidateId }] : r.bookingId ? [{ kind: "booking", id: r.bookingId }] : [])),
      );
      return {
        from,
        label: shorten(`${b.title}${from.all ? "" : " (people sent to)"}`, 160),
        short: shorten(b.title),
        href: batchPath(b.id),
        facts: {
          ...NO_FACTS,
          title: b.values.job ?? null,
          venue: b.values.venue ?? null,
          link: b.values.link ?? null,
          earlier: { language: b.language, values: b.values },
          suggestedTemplate: templateRefOf(b),
        },
        people,
        capped,
      };
    }
    case "cv": {
      assertCan(ctx, "candidates.view");
      const [cv] = await db
        .select({ id: cvSubmissions.id, code: cvSubmissions.code, countryCode: cvSubmissions.preferredCountryCode, countryName: countries.name })
        .from(cvSubmissions)
        .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
        .where(eq(cvSubmissions.id, from.id))
        .limit(1);
      if (!cv) return null;
      return {
        from,
        label: cv.code,
        short: cv.code,
        href: `/admin/cv-submissions/${cv.id}`,
        facts: { ...NO_FACTS, countryCode: cv.countryCode, countryName: cv.countryName },
        people: [{ kind: "cv", id: cv.id }],
        capped: false,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export type ResolvedPerson = {
  key: string;
  kind: PersonKind;
  id: string;
  name: string;
  firstName: string;
  trade: string | null;
  /** CV or booking reference (null for profiles). */
  ref: string | null;
  userId: string | null;
  /** The number in E.164 (server only, never sent to a page). */
  e164: string | null;
  phoneHash: string | null;
  phoneMasked: string;
  /** Staff page of the person. */
  href: string | null;
  flags: PersonFlags;
};

type RawPerson = Omit<ResolvedPerson, "key" | "e164" | "phoneHash" | "phoneMasked" | "flags" | "firstName"> & { phone: string | null; minor: boolean };

/**
 * Names, numbers and flags of the people of a batch, in the order given (refs that no longer exist are dropped).
 * Three reads for the people (CVs, profiles with their accounts, bookings), then the opt-out list, the account
 * settings and the "sent recently" check. Duplicates: the first person with a number keeps it.
 */
export async function resolvePeople(refs: readonly PersonRef[], opts: { repeatGapDays: number; now?: Date }, tx: DbOrTx = db): Promise<ResolvedPerson[]> {
  const ids = (kind: PersonKind) => [...new Set(refs.filter((r) => r.kind === kind).map((r) => r.id))];
  const [cvIds, profileIds, bookingIds] = [ids("cv"), ids("profile"), ids("booking")];
  const [cvRows, profileRows, bookingRows] = await Promise.all([
    cvIds.length
      ? tx.select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, phone: cvSubmissions.phone, trade: cvSubmissions.tradeLabel }).from(cvSubmissions).where(inArray(cvSubmissions.id, cvIds))
      : [],
    profileIds.length
      ? tx
          .select({
            id: candidateProfiles.id,
            userId: users.id,
            name: users.displayName,
            phone: sql<string | null>`case when ${users.status} = 'active' and ${candidateProfiles.deletedAt} is null then ${users.phone} end`,
            trade: sql<string | null>`coalesce(nullif(btrim(${candidateProfiles.currentJobTitle}), ''), ${candidateProfiles.preferredRoles}[1], nullif(btrim(${candidateProfiles.headline}), ''))`,
            minor: sql<boolean>`${candidateIsMinorSql}`,
          })
          .from(candidateProfiles)
          .innerJoin(users, eq(users.id, candidateProfiles.userId))
          .where(inArray(candidateProfiles.id, profileIds))
      : [],
    bookingIds.length
      ? tx
          .select({ id: slotBookings.id, slotId: slotBookings.slotId, code: slotBookings.code, name: slotBookings.name, phone: slotBookings.phone, trade: slotBookings.trade, userId: slotBookings.userId })
          .from(slotBookings)
          .where(inArray(slotBookings.id, bookingIds))
      : [],
  ]);

  const raw = new Map<string, RawPerson>();
  for (const r of cvRows) raw.set(personKey("cv", r.id), { kind: "cv", id: r.id, name: r.name, trade: r.trade, ref: r.code, userId: null, phone: r.phone, minor: false, href: `/admin/cv-submissions/${r.id}` });
  for (const r of profileRows) raw.set(personKey("profile", r.id), { kind: "profile", id: r.id, name: r.name, trade: r.trade, ref: null, userId: r.userId, phone: r.phone, minor: Boolean(r.minor), href: `/admin/candidates/${r.id}` });
  for (const r of bookingRows) raw.set(personKey("booking", r.id), { kind: "booking", id: r.id, name: r.name, trade: r.trade, ref: r.code, userId: r.userId, phone: r.phone, minor: false, href: `/admin/bookings/${r.slotId}` });

  const ordered = refs.flatMap((ref) => {
    const p = raw.get(personKey(ref.kind, ref.id));
    if (!p) return [];
    const e164 = e164Of(p.phone);
    return [{ p, e164, hash: e164 ? phoneHashOf(e164) : null }];
  });
  const hashes = ordered.flatMap((o) => (o.hash ? [o.hash] : []));
  const since = new Date((opts.now ?? new Date()).getTime() - opts.repeatGapDays * 86_400_000);
  const [list, accounts, recentRows] = await Promise.all([
    optOutsForHashes(hashes, tx),
    accountBlocks({ userIds: ordered.flatMap((o) => (o.p.userId ? [o.p.userId] : [])), phones: ordered.flatMap((o) => (o.e164 ? [o.e164] : [])) }, tx),
    opts.repeatGapDays > 0 && hashes.length
      ? tx
          .selectDistinct({ phoneHash: whatsappBatchRecipients.phoneHash, builtInKey: whatsappBatches.builtInKey, templateId: whatsappBatches.templateId })
          .from(whatsappBatchRecipients)
          .innerJoin(whatsappBatches, eq(whatsappBatches.id, whatsappBatchRecipients.batchId))
          .where(and(eq(whatsappBatchRecipients.status, "sent"), inArray(whatsappBatchRecipients.phoneHash, [...new Set(hashes)]), gte(whatsappBatchRecipients.doneAt, since)))
      : [],
  ]);
  const recent = new Map<string, string[]>();
  for (const r of recentRows) {
    const ref = templateRefOf(r);
    if (ref) recent.set(r.phoneHash, [...(recent.get(r.phoneHash) ?? []), ref]);
  }

  const seen = new Set<string>();
  return ordered.map(({ p, e164, hash }) => {
    const duplicate = hash ? seen.has(hash) : false;
    if (hash) seen.add(hash);
    const optOut: WhatsappOptOutScope | null = widerScope(widerScope(hash ? list.get(hash)?.scope : null, p.userId ? accounts.byUser.get(p.userId) : null), e164 ? accounts.byPhone.get(e164) : null);
    return {
      key: personKey(p.kind, p.id),
      kind: p.kind,
      id: p.id,
      name: p.name,
      firstName: firstNameOf(p.name),
      trade: p.trade?.trim() || null,
      ref: p.ref,
      userId: p.userId,
      href: p.href,
      e164,
      phoneHash: hash,
      phoneMasked: maskPhone(p.phone),
      flags: { noPhone: !hash, duplicate, optOut, minor: p.minor, recentRefs: hash ? (recent.get(hash) ?? []) : [] },
    };
  });
}
