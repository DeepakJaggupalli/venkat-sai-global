import "server-only";

import { DEFAULT_LOCALE } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { WhatsappBuiltInTemplate, WhatsappLanguage } from "@/db/schema/whatsapp-messages";

/**
 * The standard WhatsApp texts (worker-whatsapp catalogue), read RAW: translate() would fill or strip the
 * {placeholders}, which renderMessage() fills per person later. A missing key falls back to English.
 */
function raw(language: WhatsappLanguage, key: string): string {
  return MESSAGES[language]?.["worker-whatsapp"]?.[key] ?? MESSAGES[DEFAULT_LOCALE]["worker-whatsapp"]?.[key] ?? "";
}

/** The standard wording of a standard template in a language. */
export function standardBody(key: WhatsappBuiltInTemplate, language: WhatsappLanguage): string {
  return raw(language, `builtin.${key}`);
}

/** The fixed "Reply STOP" line every job alert ends with (not editable). */
export function stopLine(language: WhatsappLanguage): string {
  return raw(language, "footer.stop");
}
