/**
 * Caption templates for Post everywhere (client-safe: the admin preview runs the same code as the sender).
 * A template is plain text with {placeholders}. The built-in template per content type applies until the owner saves
 * one in social.caption_templates. Facts only: titles, countries, trades and salaries exactly as written on the item
 * (salary text keeps its own currency; never added up or converted), never a person's name, phone, words or photo.
 */
import { z } from "zod";

import { SETTINGS } from "@/config/settings";
import type { SocialChannel } from "@/db/schema/social-posts";

import type { SocialContentType, SocialSourceDetails, SocialTradeLine } from "./types";

export const CAPTION_CONTENT_TYPES = ["requirement_post", "news", "blog_post", "event", "notice", "worker_story", "training_batch"] as const satisfies readonly SocialContentType[];

export const CAPTION_TYPE_LABELS: Record<SocialContentType, string> = {
  requirement_post: "Requirement posters",
  news: "News",
  blog_post: "Articles",
  event: "Events",
  notice: "Notices",
  worker_story: "Worker stories",
  training_batch: "Training batches",
};

export const CAPTION_TEMPLATE_MAX = 2000;

/** Every placeholder a template may use, with what it prints. */
export const CAPTION_PLACEHOLDERS = [
  { key: "title", description: "The title of the poster, article, event, notice or batch." },
  { key: "country", description: "The country, when the item has one." },
  { key: "trades", description: "One line per trade with the salary exactly as written, for example \"Welder - 1200 SAR\"." },
  { key: "summary", description: "The short summary. Never used for worker stories." },
  { key: "date", description: "The event date or the batch start date." },
  { key: "link", description: "The link to the page where people read more or apply. Required in every template." },
  { key: "no_fee_line", description: "The no placement fee line. Always included: added at the end when a template leaves it out." },
  { key: "registration_line", description: "Our registration line, only when it is set below." },
  { key: "hashtags", description: "The hashtags, only when they are set below." },
  { key: "extra_line", description: "The extra Telugu or Hindi line, only when it is set below." },
] as const;

export type CaptionPlaceholder = (typeof CAPTION_PLACEHOLDERS)[number]["key"];

const KNOWN = new Set<string>(CAPTION_PLACEHOLDERS.map((p) => p.key));
const PLACEHOLDER_RE = /\{([a-z_]+)\}/g;

/** The common ending of every built-in template: the promise, the registration, the second language, the tags. */
const FOOTER = "{no_fee_line}\n{registration_line}\n\n{extra_line}\n\n{hashtags}";

export const BUILT_IN_CAPTION_TEMPLATES: Record<SocialContentType, string> = {
  requirement_post: `{title}\nJobs in {country}\n\n{trades}\n\nApply here: {link}\n\n${FOOTER}`,
  news: `{title}\n\n{summary}\n\nRead more: {link}\n\n${FOOTER}`,
  blog_post: `{title}\n\n{summary}\n\nRead the article: {link}\n\n${FOOTER}`,
  event: `{title}\nDate: {date}\n\n{summary}\n\nDetails: {link}\n\n${FOOTER}`,
  notice: `{title}\n\n{summary}\n\nMore: {link}\n\n${FOOTER}`,
  worker_story: `{title}\n\nRead the story: {link}\n\n${FOOTER}`,
  training_batch: `{title}\nStarts: {date}\n\n{summary}\n\nJoin the batch: {link}\n\n${FOOTER}`,
};

/** Longest caption per channel: Telegram photo captions 1024, Google Business Profile updates 1500, Instagram 2200, LinkedIn 3000, Facebook 5000. */
export const CAPTION_LIMITS: Record<SocialChannel, number> = {
  facebook: 5000,
  instagram: 2200,
  instagram_story: 2200,
  telegram: 1024,
  google: 5000,
  google_business: 1500,
  linkedin: 3000,
};

/** The lines from the Social captions settings (blank = not set; the no-fee line falls back to the default). */
export type CaptionLines = { noFeeLine: string; registrationLine: string; hashtags: string; extraLine: string };

/** Everything a template can print, already reduced to what may be posted for the content type. */
export type CaptionValues = {
  title: string;
  country: string | null;
  trades: SocialTradeLine[];
  summary: string | null;
  date: string | null;
  link: string;
  noFeeLine: string;
  registrationLine: string | null;
  hashtags: string | null;
  extraLine: string | null;
};

const DEFAULT_NO_FEE_LINE = SETTINGS["social.no_fee_line"].default;

const oneLine = (value: string | null | undefined): string | null => value?.replace(/\s+/g, " ").trim() || null;
const block = (value: string | null | undefined): string | null =>
  value
    ?.replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim() || null;

export function normalizeTemplate(template: string): string {
  return template.replace(/\r\n?/g, "\n").trim();
}

/** Content type of a source; Google job notices use the requirement template. */
export function captionTypeOf(details: Pick<SocialSourceDetails, "source">): SocialContentType {
  return details.source.type === "job" ? "requirement_post" : details.source.type;
}

/**
 * What the caption may say about an item. Worker stories carry the trade, the country and the link only (x4's title
 * for them is "A <trade> in <country> shared their story"): no summary, no date, no salary.
 */
export function captionValues(details: SocialSourceDetails, lines: CaptionLines, link: string): CaptionValues {
  const trades = details.trades.flatMap((t) => {
    const trade = oneLine(t.trade);
    return trade ? [{ trade, salary: oneLine(t.salary) }] : [];
  });
  return valuesForType(captionTypeOf(details), {
    title: oneLine(details.title) ?? "",
    country: oneLine(details.countryName),
    trades,
    summary: block(details.summary),
    date: oneLine(details.dateText),
    link,
    noFeeLine: oneLine(lines.noFeeLine) ?? DEFAULT_NO_FEE_LINE,
    registrationLine: oneLine(lines.registrationLine),
    hashtags: oneLine(lines.hashtags),
    extraLine: block(lines.extraLine),
  });
}

/** Drops what a content type may not print (worker stories: no summary, date or salary). Also used by the preview. */
export function valuesForType(type: SocialContentType, values: CaptionValues): CaptionValues {
  if (type !== "worker_story") return values;
  return { ...values, summary: null, date: null, trades: values.trades.map((t) => ({ trade: t.trade, salary: null })) };
}

/** The template that applies: the saved one when it is usable, else the built-in one. */
export function effectiveTemplate(type: SocialContentType, saved: Partial<Record<string, string>> | null | undefined): string {
  const own = saved?.[type];
  return typeof own === "string" && templateProblem(own) === null ? normalizeTemplate(own) : BUILT_IN_CAPTION_TEMPLATES[type];
}

/** Why a template cannot be saved, or null when it is fine. */
export function templateProblem(template: string): string | null {
  const text = normalizeTemplate(template);
  if (!text) return "Write a template or use the built-in one.";
  if (text.length > CAPTION_TEMPLATE_MAX) return `Keep the template under ${CAPTION_TEMPLATE_MAX} characters.`;
  if (!text.includes("{link}")) return "The template must contain {link}.";
  const unknown = [...new Set([...text.matchAll(PLACEHOLDER_RE)].map((m) => m[1]!).filter((key) => !KNOWN.has(key)))];
  if (unknown.length) return `Unknown placeholder: ${unknown.map((k) => `{${k}}`).join(", ")}.`;
  return null;
}

type Fill = Record<CaptionPlaceholder, string>;

function tradeLines(trades: readonly SocialTradeLine[], hidden: number): string {
  const lines = trades.map((t) => (t.salary ? `${t.trade} - ${t.salary}` : t.trade));
  if (hidden > 0) lines.push(`...and ${hidden} more`);
  return lines.join("\n");
}

/**
 * One pass over the template: a line whose placeholders are all empty is dropped (so "Jobs in {country}" disappears
 * without a country), runs of empty lines collapse to one. Values are inserted once and never read as placeholders.
 */
function render(template: string, fill: Fill): string {
  const out: string[] = [];
  for (const line of template.split("\n")) {
    const keys = [...line.matchAll(PLACEHOLDER_RE)].map((m) => m[1]!).filter((key) => KNOWN.has(key));
    if (keys.length && keys.every((key) => !fill[key as CaptionPlaceholder])) continue;
    out.push(line.replace(PLACEHOLDER_RE, (match, key: string) => (KNOWN.has(key) ? fill[key as CaptionPlaceholder] : match)).trimEnd());
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function fillFor(values: CaptionValues, trades: readonly SocialTradeLine[], summary: string | null): Fill {
  return {
    title: values.title,
    country: values.country ?? "",
    trades: tradeLines(trades, values.trades.length - trades.length),
    summary: summary ?? "",
    date: values.date ?? "",
    link: values.link,
    no_fee_line: values.noFeeLine,
    registration_line: values.registrationLine ?? "",
    hashtags: values.hashtags ?? "",
    extra_line: values.extraLine ?? "",
  };
}

/** Cut at a word boundary with an ellipsis; null when too little would be left to be useful. */
function shorten(text: string, max: number): string | null {
  if (max < 40) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 3);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}...`;
}

/**
 * The finished caption for one channel. A template without {link} or {no_fee_line} gets them added at the end.
 * Over the channel's limit: fewer trades first, then a shorter summary; the link and the no-fee line are never cut
 * (last resort: title, link and the no-fee line only).
 */
export function fillCaption(template: string, values: CaptionValues, limit: number = CAPTION_LIMITS.facebook): string {
  let base = normalizeTemplate(template);
  if (!base.includes("{link}")) base = `${base}\n\n{link}`;
  if (!base.includes("{no_fee_line}")) base = `${base}\n\n{no_fee_line}`;

  let trades = values.trades;
  let summary = values.summary;
  let text = render(base, fillFor(values, trades, summary));
  while (text.length > limit && trades.length > 0) {
    trades = trades.slice(0, -1);
    text = render(base, fillFor(values, trades, summary));
  }
  if (text.length > limit && summary) {
    summary = shorten(summary, summary.length - (text.length - limit));
    text = render(base, fillFor(values, trades, summary));
  }
  if (text.length <= limit) return text;

  const tail = `${values.link}\n${values.noFeeLine}`;
  const title = shorten(values.title, limit - tail.length - 1);
  return (title ? `${title}\n${tail}` : tail).slice(0, Math.max(limit, tail.length));
}

/** Form for the templates: one optional textarea per content type; blank = use the built-in one. */
export const captionTemplatesSchema = z
  .object(Object.fromEntries(CAPTION_CONTENT_TYPES.map((type) => [type, z.string().max(CAPTION_TEMPLATE_MAX + 200).optional()])) as Record<SocialContentType, z.ZodOptional<z.ZodString>>)
  .superRefine((input, ctx) => {
    for (const type of CAPTION_CONTENT_TYPES) {
      const value = input[type];
      if (value === undefined) continue;
      const problem = templateProblem(value);
      if (problem) ctx.addIssue({ code: "custom", path: [type], message: problem });
    }
  });

export type CaptionTemplatesInput = z.output<typeof captionTemplatesSchema>;
