import { describe, expect, it } from "vitest";

import { renderWidgetPage, WIDGET_HEADING } from "./render";
import type { WidgetOpening, WidgetView } from "./view";

function opening(overrides: Partial<WidgetOpening> = {}): WidgetOpening {
  return {
    id: "p1",
    title: "Dubai - Mechanical helper",
    href: "/requirements/dubai-mechanical-helper?utm_source=job_widget&utm_medium=embed&utm_campaign=aditya-iti",
    countryName: "United Arab Emirates",
    flag: "/flags/ae.svg",
    trades: "Mechanical helper, Rigger",
    postedAt: "2026-11-30T06:00:00.000Z",
    posted: "3 days ago",
    ...overrides,
  };
}

const list = (overrides: Partial<Extract<WidgetView, { kind: "list" }>> = {}): WidgetView => ({
  kind: "list",
  theme: "light",
  scope: null,
  openings: [opening()],
  seeAllHref: "/requirements?utm_source=job_widget&utm_medium=embed",
  ...overrides,
});

describe("renderWidgetPage", () => {
  it("is a complete, script-free page with the heading and a no-fee line", () => {
    const html = renderWidgetPage(list());
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain(`<h1>${WIDGET_HEADING}</h1>`);
    expect(WIDGET_HEADING).toBe("Latest overseas openings - Venkat Sai Global");
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain("We never charge candidates to apply.");
    expect(html).not.toMatch(/<script|<link|<iframe|cookie|https?:\/\/fonts/i);
  });

  it("links each opening to its page in a new tab, escaped", () => {
    const html = renderWidgetPage(list());
    expect(html).toContain(
      '<a href="/requirements/dubai-mechanical-helper?utm_source=job_widget&amp;utm_medium=embed&amp;utm_campaign=aditya-iti" target="_blank" rel="noopener">Dubai - Mechanical helper<span class="sr-only"> (opens in a new tab)</span></a>',
    );
    expect(html).toContain('<img class="flag" src="/flags/ae.svg" alt="" width="18" height="12" loading="lazy"><span>United Arab Emirates</span>');
    expect(html).toContain('Posted <time datetime="2026-11-30T06:00:00.000Z">3 days ago</time>');
    expect(html).toContain('<p class="trades">Mechanical helper, Rigger</p>');
    expect(html).toContain('<a class="cta" href="/requirements?utm_source=job_widget&amp;utm_medium=embed" target="_blank" rel="noopener">See all openings');
  });

  it("escapes poster text", () => {
    const html = renderWidgetPage(list({ scope: "<b>x</b>", openings: [opening({ title: '<img src=x onerror="alert(1)">', countryName: "A & B", trades: "</p><script>", flag: null })] }));
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("<span>A &amp; B</span>");
    expect(html).toContain('<p class="scope">&lt;b&gt;x&lt;/b&gt;</p>');
  });

  it("leaves out the country, flag and trades when there are none", () => {
    const html = renderWidgetPage(list({ openings: [opening({ countryName: null, flag: null, trades: null })] }));
    expect(html).not.toContain('class="flag"');
    expect(html).not.toContain('class="trades"');
    expect(html).toContain('<p class="meta"><span>Posted');
  });

  it("switches to the dark colours", () => {
    expect(renderWidgetPage(list({ theme: "dark" }))).toContain('<main class="widget dark">');
    expect(renderWidgetPage(list())).toContain('<main class="widget">');
  });

  it("shows a neutral box with a link to the website when there is nothing to list", () => {
    const empty = renderWidgetPage({ kind: "notice", theme: "light", reason: "empty", homeHref: "/?utm_source=job_widget&utm_medium=embed" });
    expect(empty).toContain('<main class="widget notice">');
    expect(empty).toContain("No openings are listed right now.");
    expect(empty).toContain('<a class="cta" href="/?utm_source=job_widget&amp;utm_medium=embed" target="_blank" rel="noopener">Visit Venkat Sai Global');
    expect(empty).not.toContain("<ul");

    const off = renderWidgetPage({ kind: "notice", theme: "dark", reason: "unavailable", homeHref: "/" });
    expect(off).toContain('<main class="widget notice dark">');
    expect(off).toContain("See the latest overseas openings on our website.");
  });
});
