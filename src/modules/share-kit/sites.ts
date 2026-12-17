/**
 * Share kit sites (client-safe, pure): the built-in job sites and chat apps without a posting API, the merge with the
 * owner's overrides and custom sites (setting share_kit.sites), and the ready text per site.
 *
 * Posting pages are the sites' main https addresses only; the owner checks each one and changes it to the page they
 * post from. A posting page may hold {text}: it is replaced by the ready text, URL-encoded (wa.me share links).
 */
import type { ShareKitSitesSetting } from "@/config/settings";
import { SHARE_SITE_KEY_RE } from "@/db/schema/share-kit";

export { SHARE_SITE_KEY_RE };

/** Sites admin (Post everywhere, Share kit sites tab). */
export const SHARE_KIT_SITES_PATH = "/admin/social/share-kit";

export const SHARE_IMAGE_SIZES = ["square", "story", "landscape"] as const;
export type ShareImageSize = (typeof SHARE_IMAGE_SIZES)[number];
export const SHARE_IMAGE_LABELS: Record<ShareImageSize, string> = { square: "Square", story: "Story", landscape: "Landscape" };

export const SHARE_SITE_LIMITS = { name: 60, postUrl: 500, text: 1500, sites: 40 } as const;

/** Placeholders a site text may use. {no_fee_line} is added at the end when a text leaves it out, and so is {link}. */
export const SHARE_TEXT_PLACEHOLDERS = ["{title}", "{country}", "{trades}", "{link}", "{no_fee_line}", "{registration_line}"] as const;

export type ShareSite = {
  key: string;
  name: string;
  /** https posting page; may contain {text}. */
  postUrl: string;
  /** Text template with placeholders. */
  text: string;
  image: ShareImageSize;
  enabled: boolean;
  builtIn: boolean;
};

type BuiltInSite = Pick<ShareSite, "key" | "name" | "postUrl" | "text" | "image">;

const JOB_SITE_TEXT = [
  "{title}",
  "Country: {country}",
  "Trades: {trades}",
  "",
  "Venkat Sai Global (Venkat Sai Welding Works and Testing Center), Visakhapatnam, is recruiting for this requirement.",
  "{no_fee_line}",
  "{registration_line}",
  "",
  "See the full requirement and send your CV: {link}",
].join("\n");

const SHORT_TEXT = ["{title}", "Country: {country}", "Trades: {trades}", "{no_fee_line}", "Send your CV: {link}"].join("\n");

/** Starting text for a custom site the owner adds. */
export const NEW_SHARE_SITE_TEXT = SHORT_TEXT;

const SOCIAL_TEXT = ["Now hiring: {title}", "Country: {country}", "Trades: {trades}", "", "{no_fee_line}", "{registration_line}", "", "Full details and how to apply: {link}"].join("\n");

const WHATSAPP_TEXT = ["*{title}*", "Country: {country}", "Trades: {trades}", "", "{no_fee_line}", "{registration_line}", "", "See the details and send your CV: {link}"].join("\n");

const WHATSAPP_STATUS_TEXT = ["{title}", "{country}", "{no_fee_line}", "Apply: {link}"].join("\n");

const WHATSAPP_SHARE = "https://wa.me/?text={text}";

/** Built-in sites in their default order. Keys are stored with visits and CVs: never rename one. */
export const BUILT_IN_SHARE_SITES: readonly BuiltInSite[] = [
  { key: "naukri", name: "Naukri", postUrl: "https://www.naukri.com/", text: JOB_SITE_TEXT, image: "square" },
  { key: "naukrigulf", name: "Naukrigulf", postUrl: "https://www.naukrigulf.com/", text: JOB_SITE_TEXT, image: "square" },
  { key: "indeed", name: "Indeed", postUrl: "https://employers.indeed.com/", text: JOB_SITE_TEXT, image: "square" },
  { key: "apna", name: "Apna", postUrl: "https://apna.co/", text: SHORT_TEXT, image: "square" },
  { key: "workindia", name: "WorkIndia", postUrl: "https://www.workindia.in/", text: SHORT_TEXT, image: "square" },
  { key: "shine", name: "Shine", postUrl: "https://www.shine.com/", text: JOB_SITE_TEXT, image: "square" },
  { key: "foundit", name: "foundit", postUrl: "https://www.foundit.in/", text: JOB_SITE_TEXT, image: "square" },
  { key: "linkedin", name: "LinkedIn", postUrl: "https://www.linkedin.com/", text: SOCIAL_TEXT, image: "landscape" },
  { key: "facebook_groups", name: "Facebook groups", postUrl: "https://www.facebook.com/groups/", text: SOCIAL_TEXT, image: "square" },
  { key: "whatsapp_status", name: "WhatsApp status", postUrl: WHATSAPP_SHARE, text: WHATSAPP_STATUS_TEXT, image: "story" },
  { key: "whatsapp_groups", name: "WhatsApp groups", postUrl: WHATSAPP_SHARE, text: WHATSAPP_TEXT, image: "square" },
  { key: "whatsapp_channel", name: "WhatsApp channel", postUrl: WHATSAPP_SHARE, text: WHATSAPP_TEXT, image: "square" },
];

const BUILT_IN_KEYS: ReadonlySet<string> = new Set(BUILT_IN_SHARE_SITES.map((s) => s.key));

export function isBuiltInShareSite(key: string): boolean {
  return BUILT_IN_KEYS.has(key);
}

/** https only, at most 500 characters, a valid address once {text} is filled in. */
export function isShareSitePostUrl(value: string): boolean {
  if (!value.startsWith("https://") || value.length > SHARE_SITE_LIMITS.postUrl || /\s/.test(value)) return false;
  try {
    return new URL(value.replaceAll("{text}", "x")).protocol === "https:";
  } catch {
    return false;
  }
}

const cleanText = (value: unknown, max: number): string | undefined => (typeof value === "string" && value.trim() && value.trim().length <= max ? value.trim() : undefined);
const cleanImage = (value: unknown): ShareImageSize | undefined => (SHARE_IMAGE_SIZES as readonly unknown[]).includes(value) ? (value as ShareImageSize) : undefined;

/**
 * Built-in sites with the owner's changes, plus their custom sites, in order. A stored value that is not valid any
 * more is ignored (the built-in default stays); a custom site missing its name, posting page or text is left out.
 */
export function mergeShareSites(saved: ShareKitSitesSetting | null | undefined): ShareSite[] {
  const stored = saved && typeof saved === "object" ? saved : {};
  const rows: { site: ShareSite; order: number; index: number }[] = [];
  BUILT_IN_SHARE_SITES.forEach((base, index) => {
    const o = stored[base.key] ?? {};
    const postUrl = cleanText(o.postUrl, SHARE_SITE_LIMITS.postUrl);
    rows.push({
      site: {
        key: base.key,
        name: cleanText(o.name, SHARE_SITE_LIMITS.name) ?? base.name,
        postUrl: postUrl && isShareSitePostUrl(postUrl) ? postUrl : base.postUrl,
        text: cleanText(o.text, SHARE_SITE_LIMITS.text) ?? base.text,
        image: cleanImage(o.image) ?? base.image,
        enabled: o.enabled !== false,
        builtIn: true,
      },
      order: Number.isInteger(o.order) ? o.order! : index,
      index,
    });
  });
  Object.entries(stored).forEach(([key, o], i) => {
    if (BUILT_IN_KEYS.has(key) || !SHARE_SITE_KEY_RE.test(key) || !o) return;
    const name = cleanText(o.name, SHARE_SITE_LIMITS.name);
    const postUrl = cleanText(o.postUrl, SHARE_SITE_LIMITS.postUrl);
    const text = cleanText(o.text, SHARE_SITE_LIMITS.text);
    if (!name || !postUrl || !isShareSitePostUrl(postUrl) || !text) return;
    rows.push({ site: { key, name, postUrl, text, image: cleanImage(o.image) ?? "square", enabled: o.enabled !== false, builtIn: false }, order: Number.isInteger(o.order) ? o.order! : 1000 + i, index: 1000 + i });
  });
  return rows.sort((a, b) => a.order - b.order || a.index - b.index).map((r) => r.site);
}

/**
 * The list as the admin form sent it → what share_kit.sites stores: the order of every site, and for built-in sites
 * only what differs from the default (so a better default text in a later release still reaches unchanged sites).
 */
export function shareSitesToSetting(sites: readonly Omit<ShareSite, "builtIn">[]): ShareKitSitesSetting {
  const out: ShareKitSitesSetting = {};
  sites.forEach((site, order) => {
    const base = BUILT_IN_SHARE_SITES.find((b) => b.key === site.key);
    if (!base) {
      out[site.key] = { name: site.name, postUrl: site.postUrl, text: site.text, image: site.image, enabled: site.enabled, order };
      return;
    }
    out[site.key] = {
      ...(site.name !== base.name ? { name: site.name } : {}),
      ...(site.postUrl !== base.postUrl ? { postUrl: site.postUrl } : {}),
      ...(site.text !== base.text ? { text: site.text } : {}),
      ...(site.image !== base.image ? { image: site.image } : {}),
      ...(site.enabled ? {} : { enabled: false }),
      order,
    };
  });
  return out;
}

/** A key for a new custom site from its name ("Gulf Jobs Group" → "gulf_jobs_group"), unique among `taken`. */
export function shareSiteKeyFromName(name: string, taken: Iterable<string>): string | null {
  const used = new Set(taken);
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 28) || "site";
  const stem = base.length >= 2 ? base : `${base}_site`;
  for (let n = 1; n < 100; n++) {
    const key = n === 1 ? stem : `${stem}_${n}`;
    if (!used.has(key) && SHARE_SITE_KEY_RE.test(key)) return key;
  }
  return null;
}

export type ShareTextValues = { title: string; country: string; trades: string; link: string; noFeeLine: string; registrationLine: string };

/**
 * Fill a site's text. A line whose placeholders are all empty (no country, no registration line) is left out, the
 * no-fee line and the link are added when the text leaves them out, and blank lines never pile up.
 */
export function renderShareText(template: string, values: ShareTextValues): string {
  const map: Record<string, string> = {
    "{title}": values.title.trim(),
    "{country}": values.country.trim(),
    "{trades}": values.trades.trim(),
    "{link}": values.link.trim(),
    "{no_fee_line}": values.noFeeLine.trim(),
    "{registration_line}": values.registrationLine.trim(),
  };
  const lines = template.replace(/\r\n?/g, "\n").split("\n");
  const kept = lines.flatMap((line) => {
    const used = SHARE_TEXT_PLACEHOLDERS.filter((p) => line.includes(p));
    if (used.length && used.every((p) => !map[p])) return [];
    return [SHARE_TEXT_PLACEHOLDERS.reduce((out, p) => out.replaceAll(p, map[p] ?? ""), line).trimEnd()];
  });
  if (map["{no_fee_line}"] && !template.includes("{no_fee_line}")) kept.push("", map["{no_fee_line}"]);
  if (map["{link}"] && !template.includes("{link}")) kept.push("", map["{link}"]);
  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The site's posting page with {text} filled in (URL-encoded). */
export function shareSiteOpenUrl(postUrl: string, text: string): string {
  return postUrl.replaceAll("{text}", encodeURIComponent(text));
}
