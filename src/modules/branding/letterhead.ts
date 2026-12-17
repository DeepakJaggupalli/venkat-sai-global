import "server-only";

import { loadSiteContact } from "@/components/public/services/contact-data";
import type { FeatureKey } from "@/config/features";
import { BRAND } from "@/config/site";
import { absoluteUrl } from "@/lib/env";
import { getSettings, isFeatureEnabled } from "@/modules/settings";
import type { LetterheadInput } from "@/server/pdf/letterhead";

import { letterheadContactLine, websiteHost } from "./contact-line";

/** Which PDFs a letterhead is for; each family has its own switch under brand.look. */
export type LetterheadFamily = "documents" | "packs" | "reports";

const FAMILY_SWITCH = {
  documents: "brand.letterhead_documents",
  packs: "brand.letterhead_packs",
  reports: "brand.letterhead_reports",
} as const satisfies Record<LetterheadFamily, FeatureKey>;

/**
 * The letterhead as it is set now (Letterhead settings and the website contact details), whatever the family switches
 * say: for the sample letter on the branding page. Blank settings stay blank, so nothing is invented.
 */
export async function currentLetterhead(): Promise<LetterheadInput> {
  const [s, { contact, legalName }] = await Promise.all([
    getSettings(["letterhead.tagline", "letterhead.registration_line", "letterhead.footer_line", "letterhead.show_contact"]),
    loadSiteContact(),
  ]);
  return {
    name: BRAND.name,
    legalEntity: legalName ?? BRAND.legalEntity,
    tagline: s["letterhead.tagline"].trim(),
    registrationLine: s["letterhead.registration_line"].trim(),
    contactLine: s["letterhead.show_contact"] ? letterheadContactLine(contact, websiteHost(absoluteUrl("/"))) : "",
    address: contact.addressLines.join(", ") || BRAND.headquarters,
    footerLine: s["letterhead.footer_line"].trim(),
  };
}

/** The letterhead for one family of PDFs, or null while brand.look or the family's switch is off (previous header). */
export async function loadLetterhead(family: LetterheadFamily): Promise<LetterheadInput | null> {
  if (!(await isFeatureEnabled(FAMILY_SWITCH[family]))) return null;
  return currentLetterhead();
}
