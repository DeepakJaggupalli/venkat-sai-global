import type { ContactPhone, ResolvedContact } from "@/components/public/contact-links";

/**
 * Contact lines printed by the letterhead and the refreshed email (pure). Numbers carry the country code, because
 * letters and emails reach employers abroad; the website is the platform's own host.
 */

/** "94942 63388" (+91) -> "+91 94942 63388"; a number already written with a "+" stays as it is. */
export function printedPhone(phone: ContactPhone): string {
  const display = phone.display.trim();
  if (display.startsWith("+")) return display;
  return phone.e164.startsWith("+91") && display.replace(/\D/g, "").length === 10 ? `+91 ${display}` : phone.e164;
}

/** Letterhead: the first two office phones, the main email and the website. */
export function letterheadContactLine(contact: ResolvedContact, website: string): string {
  const phones = contact.phones.slice(0, 2).map(printedPhone).join(", ");
  return [phones ? `Phone ${phones}` : "", contact.emails[0] ?? "", website].filter(Boolean).join(" · ");
}

/** Email footer: the office phone and WhatsApp number (one entry when they are the same number). */
export function emailContactLine(contact: ResolvedContact): string {
  const phone = contact.phones[0];
  const whatsapp = printedPhone(contact.whatsapp);
  if (!phone || phone.e164 === contact.whatsapp.e164) return `Call or WhatsApp ${whatsapp}`;
  return `Call ${printedPhone(phone)} · WhatsApp ${whatsapp}`;
}

/** "venkatsaiglobal.com" from the app URL (no scheme, no "www."). */
export function websiteHost(appUrl: string): string {
  try {
    return new URL(appUrl).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}
