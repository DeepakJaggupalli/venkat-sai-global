import "server-only";

import { loadSiteContact } from "@/components/public/services/contact-data";
import { absoluteUrl } from "@/lib/env";
import type { EmailLook } from "@/modules/notifications/email-layout";
import { getSettings, isFeatureEnabled } from "@/modules/settings";

import { emailContactLine } from "./contact-line";

export type { EmailLook };

/**
 * The refreshed notification email look, or null while brand.look or brand.email_refresh is off (buildEmail then
 * returns the previous layout). Read once per dispatch by the caller; nothing is cached across requests, so a
 * settings change shows in the next email.
 */
export async function loadEmailLook(): Promise<EmailLook | null> {
  if (!(await isFeatureEnabled("brand.email_refresh"))) return null;
  const s = await getSettings(["email_look.footer_line", "email_look.show_contact"]);
  const contactLine = s["email_look.show_contact"] ? emailContactLine((await loadSiteContact()).contact) : null;
  return { logoUrl: absoluteUrl("/apple-icon"), contactLine, footerLine: s["email_look.footer_line"].trim() || null };
}
