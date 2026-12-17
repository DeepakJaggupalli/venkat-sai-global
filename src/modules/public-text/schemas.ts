import { z } from "zod";

import { PUBLIC_TEXT_KEY_RE, PUBLIC_TEXT_LOCALES, PUBLIC_TEXT_MAX_LENGTH, PUBLIC_TEXT_SCOPE_RE } from "@/db/schema/public-text";

import { findScope, placeholdersOf } from "./scopes";

/** Zod schemas of the Website text actions (client-safe). The placeholder check against the code text is in the service. */

/** Plain text: line breaks kept, other control characters removed, Windows line ends normalised, ends trimmed. */
export function cleanText(raw: string): string {
  return (
    raw
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .trim()
  );
}

const HTML_TAG_RE = /<\/?[a-z][^>]*>/i;

export const textScopeSchema = z
  .string()
  .regex(PUBLIC_TEXT_SCOPE_RE, "Unknown page.")
  .refine((scope) => findScope(scope) !== null, "This page cannot be edited here.");
export const textKeySchema = z.string().regex(PUBLIC_TEXT_KEY_RE, "Unknown text.");
export const textLocaleSchema = z.enum(PUBLIC_TEXT_LOCALES);

export const textValueSchema = z
  .string()
  .transform(cleanText)
  .pipe(
    z
      .string()
      .min(1, "Write the text, or use Revert to original.")
      .max(PUBLIC_TEXT_MAX_LENGTH, `Keep it under ${PUBLIC_TEXT_MAX_LENGTH} characters.`)
      .refine((v) => !HTML_TAG_RE.test(v), "Plain text only: no HTML tags."),
  );

export const textRefSchema = z.object({ scope: textScopeSchema, key: textKeySchema, locale: textLocaleSchema });
export type TextRef = z.output<typeof textRefSchema>;

/** One text in one language: "draft" saves it for preview, "publish" puts it live. */
export const saveTextSchema = textRefSchema.extend({ value: textValueSchema, intent: z.enum(["draft", "publish"]) });
export type SaveTextInput = z.output<typeof saveTextSchema>;

export const scopeOnlySchema = z.object({ scope: textScopeSchema });

/**
 * Placeholder problem of an override against the code text, or null. Override text must keep exactly the `{name}`
 * placeholders of the code text, or the page would show "{name}" or lose a value.
 */
export function placeholderProblem(codeText: string | null, value: string): string | null {
  const want = codeText ? placeholdersOf(codeText) : [];
  const have = placeholdersOf(value);
  const missing = want.filter((p) => !have.includes(p));
  if (missing.length) return `Keep ${missing.map((p) => `{${p}}`).join(" and ")} in the text.`;
  const extra = have.filter((p) => !want.includes(p));
  if (extra.length) return `Remove ${extra.map((p) => `{${p}}`).join(" and ")}: the page has no value for it.`;
  return null;
}
