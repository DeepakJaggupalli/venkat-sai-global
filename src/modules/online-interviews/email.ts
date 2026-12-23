import { BRAND } from "@/config/site";
import { formatSlotDate } from "@/modules/bookings/rules";
import { buildEmail, type BuiltEmail, type EmailLook } from "@/modules/notifications/email-layout";
import { renderTemplate } from "@/modules/notifications/render";

import { formatIndia, formatInZone } from "./rules";

/**
 * The one reminder email to the employer before an online interview day (English, the branded layout while
 * brand.email_refresh is on). Values are HTML-escaped by renderTemplate. It carries the link, the note and the times in
 * the employer's zone, never workers' names, phone numbers or documents.
 */

export type EmployerEmailInput = {
  contactName: string | null;
  title: string;
  code: string;
  date: string;
  startTime: string;
  employerTimeZone: string;
  meetingUrl: string;
  meetingNote: string | null;
  ownPhone: boolean;
  /** Venue clock times of the people with a time (cancelled bookings left out), any order. */
  times: readonly string[];
  /** Absolute site URL (no trailing slash). */
  appUrl: string;
  look: EmailLook | null;
};

const SUBJECT = "Online interview on {{day}}: {{title}}";

const BODY = [
  "Hello{{#contact}} {{contact}}{{/contact}},",
  "This is a reminder from Venkat Sai Global about the online interview day **{{title}}** (reference {{code}}).",
  "- Date: {{day}}\n- Starts: {{start}} ({{startIndia}})\n- People with an interview time: {{count}}",
  "{{#times}}Interview times in your time zone (one turn each):\n{{times}}{{/times}}",
  "Meeting link: {{meetingUrl}}{{#meetingNote}}\n\nMeeting details: {{meetingNote}}{{/meetingNote}}",
  "{{#ownPhone}}The workers join the call from their own phones.{{/ownPhone}}{{^ownPhone}}The workers join the call from our office in India.{{/ownPhone}}",
  "If the link or the time changes, please tell us. Workers are never charged for a job or an interview.",
].join("\n\n");

/** "- 10:00 am Dubai time (11:30 am India time)", "(2 people)" when several share a time; earliest first. */
export function timeLines(date: string, zone: string, times: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const t of times) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([t, n]) => `- ${formatInZone(date, t, zone)} (${formatIndia(t)})${n > 1 ? ` (${n} people)` : ""}`)
    .join("\n");
}

export function buildEmployerEmail(input: EmployerEmailInput): BuiltEmail {
  const values = {
    contact: input.contactName ?? "",
    title: input.title,
    code: input.code,
    day: formatSlotDate(input.date),
    start: formatInZone(input.date, input.startTime, input.employerTimeZone),
    startIndia: formatIndia(input.startTime),
    count: input.times.length,
    times: input.times.length ? timeLines(input.date, input.employerTimeZone, input.times) : "",
    meetingUrl: input.meetingUrl,
    meetingNote: input.meetingNote ?? "",
    ownPhone: input.ownPhone,
  };
  const rendered = renderTemplate({ subject: SUBJECT, body: BODY }, values, { timeZone: input.employerTimeZone, locale: "en", appUrl: input.appUrl });
  return buildEmail({
    locale: "en",
    subject: rendered.subject,
    preheader: `Starts ${values.start}. The meeting link is inside.`,
    bodyHtml: rendered.html,
    bodyText: rendered.text,
    cta: { label: "Open the meeting link", url: input.meetingUrl },
    brand: { name: BRAND.name, legalEntity: BRAND.legalEntity, address: BRAND.headquarters, homeUrl: `${input.appUrl}/` },
    footer: { reason: "You get this email because Venkat Sai Global added this address as the contact for an online interview day with your company." },
    look: input.look,
  });
}
