import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CALENDAR_TYPE_ITEM_LABELS, groupByDay, monthGrid } from "@/modules/office-calendar/rules";
import type { CalendarItem } from "@/modules/office-calendar/types";

import { MonthGrid } from "./month-grid";

const TODAY = "2026-12-11";
const ZONE = "Asia/Kolkata";

function passport(n: number, date: string): CalendarItem {
  const id = `0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d3${n}`;
  return {
    key: `cv_passport:${id}`,
    source: "cv_passport",
    type: "passport",
    id,
    href: `/admin/cv-submissions/${id}`,
    title: `Passport ${n}`,
    feedTitle: `Passport expires: CV VSG-CV-00045${n}`,
    detail: null,
    location: null,
    allDay: true,
    date,
    start: null,
    end: null,
    ownTimeZone: null,
    status: null,
  };
}

function render(items: CalendarItem[]) {
  const { weeks, month } = monthGrid(TODAY);
  return renderToStaticMarkup(<MonthGrid weeks={weeks} itemsByDay={groupByDay(items)} month={month} today={TODAY} zone={ZONE} types={null} />);
}

describe("MonthGrid", () => {
  it("is a table with seven column headings and marks today", () => {
    const html = render([]);
    expect(html.match(/<th [^>]*scope="col"/g)).toHaveLength(7);
    expect(html).toContain('abbr="Monday"');
    expect(html).toContain("<caption");
    expect(html.match(/aria-current="date"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="date"[^>]*>11</);
  });

  it("shows three items in a cell, then a +N more link to that day's agenda", () => {
    const html = render([1, 2, 3, 4, 5].map((n) => passport(n, "2026-12-15")));
    const cell = /<td [^>]*data-date="2026-12-15"[^>]*>([\s\S]*?)<\/td>/.exec(html)?.[1] ?? "";
    expect(cell.match(/data-testid="calendar-item"/g)).toHaveLength(3);
    expect(cell).toContain('href="/admin/calendar?view=agenda&amp;date=2026-12-15"');
    expect(cell).toMatch(/\+2 more<span class="sr-only"> on 15 December<\/span>/);
    expect(cell).toContain('aria-label="15 December, 5 dates"');
    expect(cell).toContain(`<span class="sr-only">${CALENDAR_TYPE_ITEM_LABELS.passport}: </span>`);
    expect(cell).toContain('href="/admin/cv-submissions/0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d31"');
  });

  it("keeps days outside the month, muted", () => {
    const html = render([]);
    // December 2026 starts on a Tuesday: Monday 30 November leads the grid.
    expect(html).toMatch(/<td [^>]*data-date="2026-11-30"[^>]*data-outside="true"[^>]*class="[^"]*text-muted-foreground/);
    expect(html).not.toMatch(/<td [^>]*data-date="2026-12-01"[^>]*data-outside/);
  });

  it("uses no inline styles", () => {
    expect(render([passport(1, TODAY)])).not.toContain("style=");
  });
});
