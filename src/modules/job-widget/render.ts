import { BRAND } from "@/config/site";
import { escapeHtml } from "@/modules/notifications/render";

import type { WidgetNoticeReason, WidgetOpening, WidgetView } from "./view";

/**
 * The widget as one complete HTML page (pure). No scripts, web fonts or cookies: partner websites show it in an iframe,
 * so it has to be small, fast and private. Every value is escaped. Colours follow DESIGN.md (white, near-black, one
 * accent; the dark set mirrors the .dark tokens in globals.css). The list scrolls inside the box while the heading and
 * the "See all openings" link stay in view, and the layout reads well from 300 to 600 pixels wide.
 */

export const WIDGET_HEADING = `Latest overseas openings - ${BRAND.name}`;

const NEW_TAB = '<span class="sr-only"> (opens in a new tab)</span>';

const NOTICE_TEXT: Record<WidgetNoticeReason, string> = {
  empty: "No openings are listed right now.",
  unavailable: "See the latest overseas openings on our website.",
};

const STYLES = `
*,*::before,*::after{box-sizing:border-box}
html,body{height:100%;margin:0}
body{font:14px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}
.widget{--bg:#fff;--fg:#0a0a0b;--muted:#5b6170;--line:#e9ebef;--hover:#f7f8fa;--link:#0369a1;--ring:#0284c7;--flag-ring:rgb(10 10 11/.1);color-scheme:light;display:flex;flex-direction:column;height:100%;overflow:hidden;border:1px solid var(--line);border-radius:16px;background:var(--bg);color:var(--fg)}
.widget.dark{--bg:#0a0a0b;--fg:#ededef;--muted:#a1a6b3;--line:#26262b;--hover:#141416;--link:#7dd3fc;--ring:#38bdf8;--flag-ring:rgb(255 255 255/.14);color-scheme:dark}
.head{padding:12px 16px;border-bottom:1px solid var(--line)}
h1{margin:0;font-size:15px;font-weight:700;line-height:1.3;letter-spacing:-.01em}
.scope{margin:2px 0 0;color:var(--muted);font-size:12px}
.list{flex:1;min-height:0;margin:0;padding:0;list-style:none;overflow-y:auto;overscroll-behavior:contain}
.item{position:relative;padding:10px 16px;border-bottom:1px solid var(--line)}
.item:last-child{border-bottom:0}
.item:hover{background:var(--hover)}
h2{margin:0;font-size:14px;font-weight:600;line-height:1.35;overflow-wrap:anywhere}
h2 a{color:inherit;text-decoration:none}
h2 a::after{content:"";position:absolute;inset:0}
.item:hover h2 a{text-decoration:underline;text-underline-offset:2px}
a:focus-visible{outline:2px solid var(--ring);outline-offset:2px;border-radius:4px}
.meta,.trades{margin:3px 0 0;color:var(--muted);font-size:12px}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px}
.flag{width:18px;height:12px;border-radius:2px;object-fit:cover;box-shadow:0 0 0 1px var(--flag-ring)}
.trades{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 12px;padding:6px 16px;border-top:1px solid var(--line);font-size:12px}
.free{margin:0;color:var(--muted)}
.cta{display:inline-block;padding:4px 0;color:var(--link);font-weight:600;text-decoration:underline;text-underline-offset:3px}
.notice{align-items:center;justify-content:center;gap:6px;padding:24px;text-align:center}
.text{margin:0;color:var(--muted)}
.sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
`;

function page(view: WidgetView, body: string): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<title>${escapeHtml(WIDGET_HEADING)}</title>`,
    `<style>${STYLES}</style>`,
    "</head>",
    "<body>",
    `<main class="widget${view.kind === "notice" ? " notice" : ""}${view.theme === "dark" ? " dark" : ""}">${body}</main>`,
    "</body>",
    "</html>",
  ].join("\n");
}

function link(href: string, text: string, className?: string): string {
  return `<a${className ? ` class="${className}"` : ""} href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(text)}${NEW_TAB}</a>`;
}

function opening(o: WidgetOpening): string {
  const flag = o.flag ? `<img class="flag" src="${escapeHtml(o.flag)}" alt="" width="18" height="12" loading="lazy">` : "";
  const country = o.countryName ? `${flag}<span>${escapeHtml(o.countryName)}</span><span aria-hidden="true">·</span>` : "";
  return [
    '<li class="item">',
    `<h2>${link(o.href, o.title)}</h2>`,
    `<p class="meta">${country}<span>Posted <time datetime="${escapeHtml(o.postedAt)}">${escapeHtml(o.posted)}</time></span></p>`,
    o.trades ? `<p class="trades">${escapeHtml(o.trades)}</p>` : "",
    "</li>",
  ].join("");
}

/** The whole widget page for a view. */
export function renderWidgetPage(view: WidgetView): string {
  const heading = `<h1>${escapeHtml(WIDGET_HEADING)}</h1>`;
  if (view.kind === "notice") {
    return page(view, `${heading}<p class="text">${escapeHtml(NOTICE_TEXT[view.reason])}</p>${link(view.homeHref, `Visit ${BRAND.name}`, "cta")}`);
  }
  const head = `<header class="head">${heading}${view.scope ? `<p class="scope">${escapeHtml(view.scope)}</p>` : ""}</header>`;
  const list = `<ul class="list" aria-label="Openings">${view.openings.map(opening).join("")}</ul>`;
  const foot = `<footer class="foot"><p class="free">We never charge candidates to apply.</p>${link(view.seeAllHref, "See all openings", "cta")}</footer>`;
  return page(view, `${head}${list}${foot}`);
}
