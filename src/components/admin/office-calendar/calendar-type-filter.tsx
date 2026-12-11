"use client";

import { useState } from "react";

import { useUrlFilters } from "@/components/shared/filters";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CalendarType } from "@/modules/office-calendar/types";

import { TYPE_ICONS } from "./type-style";

type Props = {
  options: { value: CalendarType; label: string }[];
  selected: CalendarType[];
  allSelected: boolean;
};

/**
 * Show or hide kinds of dates (?types=, kept in the URL). Every kind on, or the last one switched off, removes the
 * parameter: no list means all. The page dims while it reloads (FilterScope).
 */
export function CalendarTypeFilter({ options, selected, allSelected }: Props) {
  const { setParam } = useUrlFilters();
  // Pressed at once; the page sends the same list back after it reloads (the page keys this component by it).
  const [value, setValue] = useState<string[]>(allSelected ? options.map((o) => o.value) : selected);

  function choose(next: string[]) {
    const kinds = options.map((o) => o.value).filter((v) => next.includes(v));
    const all = kinds.length === 0 || kinds.length === options.length;
    setValue(all ? options.map((o) => o.value) : kinds);
    setParam("types", all ? null : kinds.join(","));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup type="multiple" variant="outline" size="sm" spacing={1} value={value} onValueChange={choose} aria-label="Kinds of dates" data-testid="calendar-type-filter" className="flex-wrap">
        {options.map((o) => {
          const Icon = TYPE_ICONS[o.value];
          return (
            <ToggleGroupItem key={o.value} value={o.value} data-type={o.value} className="data-[state=off]:text-muted-foreground">
              <Icon aria-hidden="true" />
              {o.label}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      {allSelected ? null : (
        <Button variant="ghost" size="sm" onClick={() => choose([])} data-testid="calendar-show-all">
          Show all
        </Button>
      )}
    </div>
  );
}
