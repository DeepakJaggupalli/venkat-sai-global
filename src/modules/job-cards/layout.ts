/**
 * Job cards (client-safe, pure): sizes, page paths and the text fitting rules of the card picture. The card's font is
 * Latin only, so text in other scripts is flagged on the page instead of being drawn as empty boxes.
 */
export const JOB_CARD_SIZES = ["square", "story"] as const;
export type JobCardSize = (typeof JOB_CARD_SIZES)[number];
export const JOB_CARD_SIZE_LABELS: Record<JobCardSize, string> = { square: "Square", story: "Story" };

/** Longest title drawn on a card; a longer one is cut at a word with "...". Trades and pay are never cut. */
export const JOB_CARD_TITLE_MAX = 110;

export function jobCardsPagePath(posterId: string): string {
  return `/admin/requirements/posters/${posterId}/cards`;
}

/** The card picture; `qr` = a share kit site key (blank = the requirement page). */
export function jobCardImagePath(posterId: string, size: JobCardSize, opts: { qr?: string | null; download?: boolean } = {}): string {
  const query = new URLSearchParams({ size });
  if (opts.qr) query.set("qr", opts.qr);
  if (opts.download) query.set("download", "1");
  return `${jobCardsPagePath(posterId)}/image?${query.toString()}`;
}

export function jobCardFileName(slug: string, size: JobCardSize): string {
  return `job-card-${slug.replace(/[^a-z0-9-]/g, "").slice(0, 80) || "poster"}-${size}.png`;
}

/** Basic Latin, Latin-1, Latin Extended A/B and Additional, punctuation, currency signs and letter-like symbols. */
const NON_LATIN_RE = /[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A0-\u20CF\u2100-\u214F]/u;

export function hasNonLatinText(texts: readonly (string | null | undefined)[]): boolean {
  return texts.some((t) => typeof t === "string" && NON_LATIN_RE.test(t));
}

/** Whitespace collapsed; cut at a word with "..." past `max` characters. */
export function fitText(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 3);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}...`;
}

/** Story pictures are taller: the same blocks with larger type. */
const SCALE: Record<JobCardSize, number> = { square: 1, story: 1.25 };

/** Title size in pixels: smaller for longer titles. */
export function jobCardTitleSize(title: string, size: JobCardSize): number {
  const n = title.length;
  const base = n <= 28 ? 80 : n <= 48 ? 66 : n <= 72 ? 54 : 46;
  return Math.round(base * SCALE[size]);
}

/** Trade line size in pixels: smaller for more or longer lines, so the lines fit without cutting the pay. */
export function jobCardTradeSize(lines: readonly string[], size: JobCardSize): number {
  const longest = lines.reduce((max, l) => Math.max(max, l.length), 0);
  const count = lines.length;
  let base = count <= 3 ? 38 : count <= 6 ? 32 : count <= 9 ? 26 : 22;
  if (longest > 40) base -= 4;
  if (longest > 60) base -= 4;
  return Math.round(base * SCALE[size]);
}

export function jobCardScale(size: JobCardSize): number {
  return SCALE[size];
}

/** The QR's web address without https:// and a trailing slash; only the host when the whole address is too long. */
export function shortWebAddress(url: string, max = 44): string {
  try {
    const u = new URL(url);
    const full = `${u.host}${u.pathname.replace(/\/+$/, "")}`;
    return full.length <= max ? full : u.host;
  } catch {
    return url;
  }
}
