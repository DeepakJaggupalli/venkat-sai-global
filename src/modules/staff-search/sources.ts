/**
 * Staff search: the kinds of record it finds, their switches, permissions and "See all" lists, and the Command
 * Centre pages match (client-safe: the palette, the search page and the server queries share them).
 */
import type { FeatureKey } from "@/config/features";
import type { NavSection } from "@/config/navigation";
import type { PlatformPermission } from "@/config/permissions";

export const STAFF_SEARCH_PATH = "/admin/search";

/** Kinds of record read from the database (the pages come from the menu, in the browser or on the page). */
export const RECORD_SOURCES = ["cvs", "candidates", "employers", "requirements", "bookings", "tasks"] as const;
export type RecordSource = (typeof RECORD_SOURCES)[number];
export const STAFF_SEARCH_SOURCES = [...RECORD_SOURCES, "pages"] as const;
export type StaffSearchSource = (typeof STAFF_SEARCH_SOURCES)[number];

export type StaffSearchSourceMeta = {
  /** Group heading. */
  label: string;
  /** What it matches (search page help). */
  matches: string;
  /** Its switch (children of admin.global_search; search.tasks also follows ops.staff_tasks). */
  feature: FeatureKey;
  /** The list's own permission; null: any staff member (tasks keep their own visibility rule, pages the menu's). */
  permission: PlatformPermission | null;
  /** "See all" link text and target (the list's own search), or null when the list has no search box. */
  listLabel: string | null;
  listHref: ((q: string) => string) | null;
};

const withQ = (path: string) => (q: string) => `${path}?${new URLSearchParams({ q })}`;

export const SOURCE_META: Record<StaffSearchSource, StaffSearchSourceMeta> = {
  cvs: {
    label: "Applicants and CVs",
    matches: "name, reference, or the last 6 or more digits of the phone number",
    feature: "search.cvs",
    permission: "candidates.view",
    listLabel: "See all in Applicants and CVs",
    listHref: withQ("/admin/cv-submissions"),
  },
  candidates: {
    label: "People Portal candidates",
    matches: "name (and email for staff who may see contact details)",
    feature: "search.candidates",
    permission: "candidates.view",
    listLabel: "Search candidate profiles",
    listHref: withQ("/admin/candidates"),
  },
  employers: {
    label: "Employers, partners and institutions",
    matches: "organisation name",
    feature: "search.employers",
    permission: "orgs.view",
    listLabel: "See all in Organisations",
    listHref: withQ("/admin/organizations"),
  },
  requirements: {
    label: "Requirements",
    matches: "reference, title or company name",
    feature: "search.requirements",
    permission: "requirements.view",
    listLabel: "See matching open requirements",
    listHref: withQ("/admin/requirements"),
  },
  bookings: {
    label: "Test and training dates",
    matches: "date reference or title, booking reference or name",
    feature: "search.bookings",
    permission: "recruitment.assessments",
    listLabel: "Open test and training dates",
    listHref: () => "/admin/bookings",
  },
  tasks: {
    label: "Staff tasks",
    matches: "task title (only tasks you can see)",
    feature: "search.tasks",
    permission: null,
    listLabel: "Open my tasks",
    listHref: () => "/admin/tasks",
  },
  pages: {
    label: "Command Centre pages",
    matches: "menu page names",
    feature: "search.pages",
    permission: null,
    listLabel: null,
    listHref: null,
  },
};

/** One result: never a phone number, email, passport or note. */
export type StaffSearchHit = {
  id: string;
  title: string;
  /** Reference code (CV, requirement, date, booking). */
  code?: string;
  /** Short second line: trade, kind, organisation type or date. */
  detail?: string;
  /** Status word. */
  status?: string;
  href: string;
};

export type StaffSearchGroup = {
  source: StaffSearchSource;
  label: string;
  hits: StaffSearchHit[];
  /** More matches than shown. */
  more: boolean;
  seeAll: { label: string; href: string } | null;
};

/** Settings bounds (also enforced in Settings): results per group 1..20, characters before searching 2..4. */
export function searchLimits(perGroup: number, minChars: number): { perGroup: number; minChars: number } {
  const clamp = (n: number, lo: number, hi: number, fallback: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback);
  return { perGroup: clamp(perGroup, 1, 20, 5), minChars: clamp(minChars, 2, 4, 2) };
}

/** Digits of a phone-like search ("98765 43210", "+91-98765..."), or null unless it is a phone number of 6+ digits. */
export function phoneDigits(q: string): string | null {
  if (!/^[\d\s+()-]+$/.test(q)) return null;
  const digits = q.replace(/\D/g, "");
  return digits.length >= 6 ? digits : null;
}

/** A group for a source with its "See all" link. */
export function makeGroup(source: StaffSearchSource, q: string, hits: StaffSearchHit[], more: boolean): StaffSearchGroup {
  const meta = SOURCE_META[source];
  return { source, label: meta.label, hits, more, seeAll: meta.listHref && meta.listLabel ? { label: meta.listLabel, href: meta.listHref(q) } : null };
}

/**
 * Command Centre pages whose menu name (or menu section) contains every word typed. `sections` must already be
 * filtered to the viewer (filterNavSections with their permissions and switches), like the sidebar.
 */
export function matchPages(sections: readonly NavSection[], q: string, limit: number): StaffSearchGroup {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const hits: StaffSearchHit[] = [];
  for (const section of sections) {
    for (const item of section.items) {
      if (seen.has(item.href)) continue;
      const text = `${item.title} ${section.title ?? ""}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) continue;
      seen.add(item.href);
      hits.push({ id: item.href, title: item.title, detail: section.title, href: item.href });
    }
  }
  // Pages whose own name starts with the text come first.
  const first = words.join(" ");
  hits.sort((a, b) => Number(b.title.toLowerCase().startsWith(first)) - Number(a.title.toLowerCase().startsWith(first)));
  return makeGroup("pages", q, hits.slice(0, limit), hits.length > limit);
}
