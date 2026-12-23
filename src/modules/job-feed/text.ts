/**
 * Plain-text helpers for the job feed (pure, client-safe). Job descriptions are sanitised rich text; the feed carries
 * plain text only, so tags are dropped, block ends become line breaks and the few common entities are decoded.
 */

/** Characters XML 1.0 does not allow (C0 controls except tab and line breaks, U+FFFE, U+FFFF). */
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (match, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[name.toLowerCase()] ?? match;
  });
}

/** Trims each line, keeps at most one blank line between paragraphs and removes characters XML cannot carry. */
export function feedText(text: string): string {
  return text
    .replace(INVALID_XML, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Rich text (HTML) to plain text: list items become "- " lines, paragraphs and breaks become line breaks. */
export function stripHtml(html: string): string {
  if (!html) return "";
  const text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|blockquote|tr)>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return feedText(decodeEntities(text));
}
