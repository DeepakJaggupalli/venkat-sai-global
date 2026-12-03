/**
 * Google review link (client-safe). The owner copies it from the Google Business Profile ("Ask for reviews").
 * Google's rules: ask every customer the same way (never only happy ones), never offer anything in return, never
 * write or buy reviews. Prompts on this site follow that: they are shown to everyone, whatever they answered.
 */

const GOOGLE_HOSTS = new Set(["g.page", "google.com", "www.google.com", "search.google.com", "maps.google.com", "maps.app.goo.gl", "goo.gl", "g.co"]);

/** The link when it is an https Google review or Maps link; "" otherwise. */
export function cleanGoogleReviewUrl(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !GOOGLE_HOSTS.has(url.hostname.toLowerCase())) return "";
    return url.toString().slice(0, 500);
  } catch {
    return "";
  }
}

/** The WhatsApp message staff send (same text for everyone). */
export function googleReviewMessage(link: string, firstName?: string | null): string {
  const hello = firstName?.trim() ? `Hello ${firstName.trim()},` : "Hello,";
  return `${hello} thank you for choosing Venkat Sai Global. If you have a minute, please share your honest experience on Google. It helps other workers find a trustworthy agency: ${link}`;
}
