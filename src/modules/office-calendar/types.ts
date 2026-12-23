/**
 * Office calendar types (client-safe: type-only imports). The value lists live in rules.ts.
 */
import type { StaffContext } from "@/modules/identity/authz";

import type { CALENDAR_SOURCE_KEYS, CALENDAR_TYPES, CALENDAR_VIEWS } from "./rules";

export type CalendarView = (typeof CALENDAR_VIEWS)[number];
export type CalendarType = (typeof CALENDAR_TYPES)[number];
export type CalendarSourceKey = (typeof CALENDAR_SOURCE_KEYS)[number];

export type ItemTone = "neutral" | "info" | "success" | "warning" | "danger";

export type CalendarItem = {
  /** "<source>:<id>": unique across the whole calendar. */
  key: string;
  source: CalendarSourceKey;
  type: CalendarType;
  id: string;
  /** Command Centre page where the item is worked. */
  href: string;
  /**
   * False: shown without a link on the web, because the viewer cannot open the page (CALENDAR_SOURCES linkPermissions).
   * A calendar link then points to the office calendar instead. Missing = linked.
   */
  linked?: boolean;
  /** Web only: may name the person, exactly as the linked page shows them to the same permission. */
  title: string;
  /** Calendar link (feed) only: reference codes and kinds, never a name, phone number, note or task title. */
  feedTitle: string;
  /** Web only: seats, stage, assignee or status. Never notes or contact details. */
  detail: string | null;
  /** Feed only: the booking venue, the assessment centre name or the public event venue. */
  location: string | null;
  allDay: boolean;
  /** YYYY-MM-DD: the calendar date of an all-day item, or the viewer-zone date of a timed item's start. */
  date: string;
  start: Date | null;
  end: Date | null;
  /** The zone the item was arranged in (interviews, events, venue slots); shown when it differs from the viewer's. */
  ownTimeZone: string | null;
  status: { label: string; tone: ItemTone } | null;
};

export type SourceQuery = {
  ctx: StaffContext;
  /** First and last day (inclusive, YYYY-MM-DD) in `zone`. */
  from: string;
  to: string;
  zone: string;
  selected: readonly CalendarType[];
  /** The sources that run in this request (a loader can skip rows another source shows). */
  sources: ReadonlySet<CalendarSourceKey>;
  limit: number;
  now: Date;
  forFeed: boolean;
};

export type SourceResult = { items: CalendarItem[]; truncated: boolean };

/** Counts for the "Still open from earlier" line; null = the viewer lacks the permission. */
export type StillOpen = { helpRequests: number | null; overdueTasks: number; overdueFollowUps: number | null };

export type CalendarPageData = {
  view: CalendarView;
  anchor: string;
  today: string;
  zone: string;
  from: string;
  to: string;
  title: string;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  /** View tabs: each keeps the date and the kinds. */
  viewHrefs: Record<CalendarView, string>;
  /** Kinds kept in the URL (null = all), for links built on the page. */
  typesParam: CalendarType[] | null;
  visibleTypes: CalendarType[];
  selectedTypes: CalendarType[];
  allSelected: boolean;
  items: CalendarItem[];
  /** Month view only: Monday-first weeks of ISO dates. */
  weeks?: string[][];
  truncated: CalendarType[];
  failed: CalendarType[];
  stillOpen: StillOpen;
};

export type OwnFeedState = {
  /** "expired": the link passed its 365 days without being stopped (New link or Save makes a new one). */
  state: "none" | "active" | "expired" | "stopped";
  types: CalendarType[];
  url?: string;
  webcalUrl?: string;
  madeAt?: Date;
  worksUntil?: Date;
  lastReadAt?: Date | null;
  stoppedAt?: Date;
  stoppedByName?: string | null;
  stoppedByAdmin?: boolean;
};

export type FeedAdminRow = {
  feedId: string;
  userId: string;
  name: string;
  types: CalendarType[];
  madeAt: Date;
  lastReadAt: Date | null;
  worksUntil: Date;
};
