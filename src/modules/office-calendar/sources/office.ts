import "server-only";

import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { cmsEntries, employerPapers, leads, organizations, requirementRequests, tasks, users } from "@/db/schema";
import type { CmsEntryStatus } from "@/db/schema/content";
import { EVENT_TYPE_OPTIONS } from "@/modules/content/collections";
import { DEFAULT_CONTENT_LOCALE } from "@/modules/content/constants";
import { ATTESTATION_LABELS, EMPLOYER_PAPER_KIND_LABELS, PAPER_ALERT_STATUSES } from "@/modules/employer-papers/constants";
import { isValidTimeZone } from "@/modules/identity/account";
import { LEAD_STATUS_LABELS, OPEN_LEAD_STATUSES, STAFF_TASK_PRIORITY_LABELS } from "@/modules/operations/constants";

import { itemHref } from "../rules";
import type { ItemTone, SourceQuery, SourceResult } from "../types";
import { asDate, capped, dayOf, todayOf, withinDays } from "./shared";

/**
 * Read-only loaders for requirement dates, follow-ups, the viewer's own tasks and CMS events. Never selected: contact
 * details, internal notes, paper reference numbers and notes, lead emails, phones and notes, task descriptions.
 */

/** Joining-by dates of requirements the employer papers alert watches (open, not drafts). */
export async function loadRequirementJoining(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({
      id: requirementRequests.id,
      code: requirementRequests.code,
      title: requirementRequests.title,
      joiningBy: requirementRequests.joiningBy,
      organizationName: sql<string | null>`coalesce(${organizations.name}, ${requirementRequests.organizationName})`,
    })
    .from(requirementRequests)
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(and(inArray(requirementRequests.status, [...PAPER_ALERT_STATUSES]), gte(requirementRequests.joiningBy, q.from), lte(requirementRequests.joiningBy, q.to)))
    .orderBy(asc(requirementRequests.joiningBy), asc(requirementRequests.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `requirement_joining:${r.id}`,
      source: "requirement_joining",
      type: "requirement",
      id: r.id,
      href: itemHref("requirement_joining", { id: r.id }),
      title: `Joining date: ${r.title} (${r.code})`,
      feedTitle: `Joining date: requirement ${r.code}`,
      detail: r.organizationName,
      location: null,
      allDay: true,
      date: r.joiningBy!,
      start: null,
      end: null,
      ownTimeZone: null,
      status: null,
    })),
  };
}

/** Employer paper expiries on watched requirements (the daily expiry alert's rule). */
export async function loadEmployerPapers(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({
      id: employerPapers.id,
      kind: employerPapers.kind,
      paperTitle: employerPapers.title,
      expiresOn: employerPapers.expiresOn,
      attestation: employerPapers.attestationStatus,
      requirementId: requirementRequests.id,
      requirementCode: requirementRequests.code,
      requirementTitle: requirementRequests.title,
    })
    .from(employerPapers)
    .innerJoin(requirementRequests, eq(requirementRequests.id, employerPapers.requirementId))
    .where(and(inArray(requirementRequests.status, [...PAPER_ALERT_STATUSES]), gte(employerPapers.expiresOn, q.from), lte(employerPapers.expiresOn, q.to)))
    .orderBy(asc(employerPapers.expiresOn), asc(employerPapers.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  const today = todayOf(q);
  return {
    truncated,
    items: rows.map((r) => {
      const other = r.kind === "other";
      const label = other ? r.paperTitle || EMPLOYER_PAPER_KIND_LABELS.other : EMPLOYER_PAPER_KIND_LABELS[r.kind];
      const expired = r.expiresOn! < today;
      return {
        key: `employer_paper:${r.id}`,
        source: "employer_paper",
        type: "requirement",
        id: r.id,
        href: itemHref("employer_paper", { id: r.requirementId }),
        title: `${label} expires: ${r.requirementTitle} (${r.requirementCode})`,
        // A paper's own title is typed by staff: the link says only the kind.
        feedTitle: `${other ? "Employer paper" : EMPLOYER_PAPER_KIND_LABELS[r.kind]} expires: requirement ${r.requirementCode}`,
        detail: ATTESTATION_LABELS[r.attestation],
        location: null,
        allDay: true,
        date: r.expiresOn!,
        start: null,
        end: null,
        ownTimeZone: null,
        status: expired ? { label: "Expired", tone: "danger" as const } : { label: "Expires", tone: "warning" as const },
      };
    }),
  };
}

/** Follow-up dates of open leads (every lead the viewer can see with leads.view). */
export async function loadLeadFollowUps(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({
      id: leads.id,
      code: leads.code,
      name: leads.name,
      organizationName: leads.organizationName,
      status: leads.status,
      at: leads.nextFollowUpAt,
      assignee: users.displayName,
    })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.assignedToUserId))
    .where(and(inArray(leads.status, [...OPEN_LEAD_STATUSES]), withinDays(leads.nextFollowUpAt, q)))
    .orderBy(asc(leads.nextFollowUpAt), asc(leads.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `lead_follow_up:${r.id}`,
      source: "lead_follow_up",
      type: "follow_up",
      id: r.id,
      href: itemHref("lead_follow_up", { id: r.id }),
      title: `Follow up: ${r.name}${r.organizationName ? `, ${r.organizationName}` : ""}`,
      feedTitle: `Follow up lead ${r.code}`,
      detail: `${LEAD_STATUS_LABELS[r.status]} · ${r.assignee ?? "Not assigned"}`,
      location: null,
      allDay: false,
      date: dayOf(r.at!, q.zone),
      start: r.at,
      end: null,
      ownTimeZone: null,
      status: null,
    })),
  };
}

const PRIORITY_STATUS: Partial<Record<keyof typeof STAFF_TASK_PRIORITY_LABELS, { label: string; tone: ItemTone }>> = {
  urgent: { label: STAFF_TASK_PRIORITY_LABELS.urgent, tone: "danger" },
  high: { label: STAFF_TASK_PRIORITY_LABELS.high, tone: "warning" },
};

/** The viewer's own open tasks with a due date (team tasks stay at /admin/tasks?view=team). */
export async function loadMyTasks(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({ id: tasks.id, title: tasks.title, priority: tasks.priority, dueAt: tasks.dueAt })
    .from(tasks)
    .where(and(eq(tasks.assignedToUserId, q.ctx.user.id), inArray(tasks.status, ["todo", "in_progress"]), withinDays(tasks.dueAt, q)))
    .orderBy(asc(tasks.dueAt), asc(tasks.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `staff_task:${r.id}`,
      source: "staff_task",
      type: "follow_up",
      id: r.id,
      href: itemHref("staff_task", { query: { task: r.id } }),
      title: r.title,
      // Staff type names into task titles, so the link says only the priority.
      feedTitle: `Task due (${STAFF_TASK_PRIORITY_LABELS[r.priority].toLowerCase()} priority)`,
      detail: `${STAFF_TASK_PRIORITY_LABELS[r.priority]} priority`,
      location: null,
      allDay: false,
      date: dayOf(r.dueAt!, q.zone),
      start: r.dueAt,
      end: null,
      ownTimeZone: null,
      status: PRIORITY_STATUS[r.priority] ?? null,
    })),
  };
}

/**
 * CMS start and end of an event. The same guarded expression as content/public-queries.ts (private there): a startsAt
 * an editor typed in another shape is skipped instead of breaking the ::timestamptz cast.
 */
const eventStart = sql<Date | string | null>`(case when ${cmsEntries.data}->>'startsAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (${cmsEntries.data}->>'startsAt')::timestamptz end)`;
const eventEnd = sql<Date | string | null>`(case when ${cmsEntries.data}->>'endsAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (${cmsEntries.data}->>'endsAt')::timestamptz end)`;

const EVENT_STATUS: Partial<Record<CmsEntryStatus, { label: string; tone: ItemTone } | null>> = {
  draft: { label: "Draft", tone: "neutral" },
  scheduled: { label: "Scheduled", tone: "info" },
  published: null,
};
const EVENT_STATUS_WORDS: Partial<Record<CmsEntryStatus, string>> = { draft: "Draft", scheduled: "Scheduled", published: "Published" };
const EVENT_TYPE_LABELS = new Map<string, string>(EVENT_TYPE_OPTIONS.map((o) => [o.value, o.label]));

/** Hiring drives, job fairs and other CMS events (English entries; drafts and scheduled ones included for planning). */
export async function loadEvents(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({
      id: cmsEntries.id,
      title: cmsEntries.title,
      status: cmsEntries.status,
      start: eventStart,
      end: eventEnd,
      timezone: sql<string | null>`${cmsEntries.data}->>'timezone'`,
      format: sql<string | null>`${cmsEntries.data}->>'format'`,
      eventType: sql<string | null>`${cmsEntries.data}->>'eventType'`,
      venueName: sql<string | null>`${cmsEntries.data}->'venue'->>'name'`,
      venueCity: sql<string | null>`${cmsEntries.data}->'venue'->>'city'`,
    })
    .from(cmsEntries)
    .where(
      and(
        eq(cmsEntries.collection, "events"),
        eq(cmsEntries.locale, DEFAULT_CONTENT_LOCALE),
        isNull(cmsEntries.deletedAt),
        inArray(cmsEntries.status, ["draft", "scheduled", "published"]),
        withinDays(eventStart, q),
      ),
    )
    .orderBy(asc(eventStart), asc(cmsEntries.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  return {
    truncated,
    items: rows.map((r) => {
      const start = asDate(r.start!);
      const end = r.end ? asDate(r.end) : null;
      const inPerson = r.format === "in_person" || r.format === "hybrid";
      const venue = inPerson ? [r.venueName, r.venueCity].filter((part) => part && part.trim()).join(", ") : "";
      const kind = r.eventType ? EVENT_TYPE_LABELS.get(r.eventType) : undefined;
      return {
        key: `cms_event:${r.id}`,
        source: "cms_event",
        type: "event",
        id: r.id,
        href: itemHref("cms_event", { id: r.id, collection: "events" }),
        title: r.title,
        // The same status words as the web badge: "(draft)" or "(scheduled)" until it is published.
        feedTitle: r.status === "published" ? r.title : `${r.title} (${(EVENT_STATUS_WORDS[r.status] ?? "Not published").toLowerCase()})`,
        detail: [EVENT_STATUS_WORDS[r.status], kind].filter(Boolean).join(" · ") || null,
        location: venue || null,
        allDay: false,
        date: dayOf(start, q.zone),
        start,
        end: end && end > start ? end : null,
        ownTimeZone: r.timezone && isValidTimeZone(r.timezone) ? r.timezone : null,
        status: EVENT_STATUS[r.status] ?? null,
      };
    }),
  };
}
