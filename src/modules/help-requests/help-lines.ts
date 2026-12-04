/**
 * The help numbers and official links shown next to the "I need help" button (pure). Built only from content that
 * already carries official sources: the government help lines in before-you-fly.ts and the Indian embassy and
 * consulate websites from the reviewed country pages. Nothing is typed here, so a number can never drift from its
 * source. Computed on the server and passed to components as plain props (the landing registry stays out of client
 * bundles).
 */
import { BEFORE_YOU_FLY, type HelpLine } from "@/modules/seo-landing/content/before-you-fly";
import { countryByCode } from "@/modules/seo-landing/registry";
import type { Source } from "@/modules/seo-landing/types";

export type HelpLineEntry = { text: string; href: string | null };
export type HelpLineGroup = { name: string; entries: HelpLineEntry[]; source: Source };
export type HelpEmbassy = { country: string; links: Source[] };
export type HelpContacts = { lines: HelpLineGroup[]; embassy: HelpEmbassy | null };

const EMAIL = /[^\s@:]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /\+?\d[\d\s-]{5,}\d/;
const DOMAIN = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/\S*)?$/i;
const MISSION = /^(Embassy of India|Consulate General of India)\b/;

/** One line of a help entry as a tappable link: tel: (digits, leading + kept), mailto: or https://. */
export function helpLineEntry(text: string): HelpLineEntry {
  const email = text.match(EMAIL);
  if (email) return { text, href: `mailto:${email[0]}` };
  const phone = text.match(PHONE);
  if (phone) {
    const digits = phone[0].replace(/\D/g, "");
    return { text, href: `tel:${phone[0].trim().startsWith("+") ? "+" : ""}${digits}` };
  }
  const domain = text.trim().match(DOMAIN);
  if (domain) return { text, href: `https://${domain[1]}${domain[2] ?? ""}` };
  return { text, href: null };
}

export function helpLineEntries(line: Pick<HelpLine, "lines">): HelpLineEntry[] {
  return line.lines.map(helpLineEntry);
}

/** Government help lines (always) and the Indian embassy and consulate links for the worker's country (Gulf only). */
export function helpContactsFor(countryCode: string | null | undefined): HelpContacts {
  const lines = BEFORE_YOU_FLY.helpLines.map((l) => ({ name: l.name, entries: helpLineEntries(l), source: l.source }));
  const country = countryByCode(countryCode);
  const links = country?.officialLinks.filter((l) => MISSION.test(l.label) && l.url.startsWith("https://")) ?? [];
  return { lines, embassy: country && links.length ? { country: country.name, links } : null };
}
