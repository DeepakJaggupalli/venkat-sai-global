"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { filterNavSections } from "@/components/layout/nav-utils";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { NAVIGATION } from "@/config/navigation";
import { searchStaffAction } from "@/modules/staff-search/actions";
import { STAFF_SEARCH_Q_MAX } from "@/modules/staff-search/schemas";
import { matchPages, STAFF_SEARCH_PATH, type StaffSearchGroup, type StaffSearchHit } from "@/modules/staff-search/sources";

import { SOURCE_ICON } from "./source-icons";

type Results = { q: string; groups: StaffSearchGroup[]; error: string | null };

export type StaffCommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Viewer's permissions and switched-on features (the pages group uses the sidebar's own filter). */
  permissions: readonly string[];
  features: readonly string[];
  perGroup: number;
  minChars: number;
};

const hitMeta = (h: StaffSearchHit) => [h.code, h.detail, h.status].filter(Boolean).join(" · ");

/**
 * Staff search palette: type at least `minChars` characters; records are searched on the server 250 ms after typing
 * stops (each source checks its own switch and permission again), menu pages in the browser. Arrow keys move, Enter
 * opens, Esc closes. Nothing typed is kept after it closes.
 */
export function StaffCommandPalette({ open, onOpenChange, permissions, features, perGroup, minChars }: StaffCommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const latest = useRef(0);

  const text = query.trim().slice(0, STAFF_SEARCH_Q_MAX);
  const ready = text.length >= minChars;
  const sections = useMemo(() => filterNavSections(NAVIGATION.admin, permissions, features), [permissions, features]);
  const pages = ready && features.includes("search.pages") ? matchPages(sections, text, perGroup) : null;
  const current = ready && results?.q === text ? results : null;
  const searching = ready && !current;
  const groups = [...(current?.groups ?? []), ...(pages && pages.hits.length ? [pages] : [])];
  const count = groups.reduce((n, g) => n + g.hits.length, 0);

  useEffect(() => {
    if (!ready) return;
    const id = ++latest.current;
    const timer = window.setTimeout(() => {
      searchStaffAction({ q: text })
        .then((res) => (res.ok ? { q: text, groups: res.data ?? [], error: null } : { q: text, groups: [], error: res.error }))
        .catch(() => ({ q: text, groups: [], error: "Search is not available right now. Try again." }))
        .then((next) => {
          if (id === latest.current) setResults(next);
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text, ready]);

  function changeOpen(next: boolean) {
    if (!next) {
      setQuery("");
      setResults(null);
    }
    onOpenChange(next);
  }

  function go(href: string) {
    changeOpen(false);
    router.push(href);
  }

  const hint = !ready
    ? `Type at least ${minChars} letters or digits.`
    : searching
      ? "Searching…"
      : current?.error
        ? current.error
        : count
          ? `${count} ${count === 1 ? "result" : "results"}.`
          : `No results for "${text}".`;

  return (
    <CommandDialog
      open={open}
      onOpenChange={changeOpen}
      title="Search the Command Centre"
      description="Find CVs, candidates, organisations, requirements, test dates, tasks and pages. Use the arrow keys to move and Enter to open."
      className="sm:max-w-xl"
    >
      <Command shouldFilter={false} loop label="Search the Command Centre" data-staff-search-palette="">
        <CommandInput value={query} onValueChange={setQuery} maxLength={STAFF_SEARCH_Q_MAX} placeholder="Name, reference, phone digits or page…" />
        <CommandList className="max-h-[min(60vh,28rem)]">
          <CommandEmpty>{hint}</CommandEmpty>
          {groups.map((g) => {
            const Icon = SOURCE_ICON[g.source];
            const seeAll = g.more ? g.seeAll : null;
            return (
              <CommandGroup key={g.source} heading={g.label}>
                {g.hits.map((h) => (
                  <CommandItem key={h.id} value={`${g.source}:${h.id}`} onSelect={() => go(h.href)}>
                    <Icon aria-hidden className="text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{h.title}</span>
                      {hitMeta(h) ? <span className="block truncate text-xs text-muted-foreground">{hitMeta(h)}</span> : null}
                    </span>
                  </CommandItem>
                ))}
                {seeAll ? (
                  <CommandItem value={`${g.source}:see-all`} onSelect={() => go(seeAll.href)} className="text-teal-strong">
                    {seeAll.label}
                  </CommandItem>
                ) : null}
              </CommandGroup>
            );
          })}
          {ready && !searching ? (
            <CommandGroup heading="More">
              <CommandItem value="search-page" onSelect={() => go(`${STAFF_SEARCH_PATH}?${new URLSearchParams({ q: text })}`)}>
                <Search aria-hidden className="text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">Open the search page for &ldquo;{text}&rdquo;</span>
              </CommandItem>
            </CommandGroup>
          ) : null}
        </CommandList>
        <div className="flex items-center justify-between gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
          {/* Screen readers hear the count or "no results"; sighted users see the list itself. */}
          <p role="status" aria-live="polite" className="sr-only">
            {ready ? hint : ""}
          </p>
          {/* The empty-list message is hidden once the "More" row shows, so "No results" and errors appear here. */}
          <p aria-hidden className="min-w-0 truncate">
            {ready && (groups.length || !searching) ? hint : ""}
          </p>
          <p aria-hidden className="hidden shrink-0 items-center gap-1 sm:flex">
            <Kbd>Enter</Kbd> to open <Kbd>Esc</Kbd> to close
          </p>
        </div>
      </Command>
    </CommandDialog>
  );
}
