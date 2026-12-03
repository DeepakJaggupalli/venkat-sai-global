/**
 * Search engine ownership codes (HTML tag method). People paste either the code or the whole tag that Google Search
 * Console or Bing Webmaster Tools shows, e.g. <meta name="google-site-verification" content="AbC123..." />.
 * Pure and client-safe.
 */

const CODE = /^[A-Za-z0-9_\-.=]{8,200}$/;

/** The code inside a pasted tag (or the pasted code itself), trimmed; "" when nothing usable was pasted. */
export function cleanVerificationCode(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  const fromTag = value.match(/content\s*=\s*["']([^"']+)["']/i)?.[1];
  const code = (fromTag ?? value).trim();
  return CODE.test(code) ? code : "";
}

/** True when the pasted text holds a usable code (blank is allowed: it removes the code). */
export function isVerificationInputValid(raw: string | null | undefined): boolean {
  return !(raw ?? "").trim() || cleanVerificationCode(raw) !== "";
}
