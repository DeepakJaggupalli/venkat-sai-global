import "server-only";

import { resolveContact } from "@/components/public/contact-links";
import { getSiteSettings } from "@/components/public/site-data";

import type { OfficeContact } from "./help-numbers";

/**
 * The office phone and WhatsApp for the worker help pages, exactly as the public layout shows them: the CMS site
 * settings (contact group) over the defaults in src/config/contact.ts. Falls back to the defaults when the settings
 * cannot be loaded (getSiteSettings settles to null).
 */
export async function getOfficeContact(): Promise<OfficeContact> {
  const contact = resolveContact((await getSiteSettings())?.contact);
  return { phone: contact.phones[0] ?? contact.whatsapp, whatsapp: contact.whatsapp };
}
