import { ExternalLink, Phone } from "lucide-react";

import { formatLabel } from "@/components/messages/labels";
import { type ContactPhone, WhatsAppIcon } from "@/components/public/contact-links";
import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";
import { telHref, whatsappHref } from "@/config/contact";
import { cn } from "@/lib/utils";
import type { HelpContacts } from "@/modules/help-requests/help-lines";

export type HelpNumbersLabels = {
  title: string;
  office: string;
  whatsapp: string;
  /** "… in {country}" */
  embassy: string;
  /** "Source: {label}" */
  source: string;
  newTab: string;
  /** Screen-reader hint after the WhatsApp button. */
  opensWhatsApp: string;
};

/** English defaults (Command Centre: staff read the numbers to the worker). */
export const HELP_NUMBERS_EN: HelpNumbersLabels = {
  title: "Help numbers",
  office: "Venkat Sai office",
  whatsapp: "WhatsApp Venkat Sai",
  embassy: "Indian embassy and consulate in {country}",
  source: "Source: {label}",
  newTab: "(opens in a new tab)",
  opensWhatsApp: "(opens WhatsApp)",
};

/** The office numbers as the public site shows them (CMS site settings over src/config/contact.ts; office-contact.ts). */
export type OfficeContact = { phone: ContactPhone; whatsapp: ContactPhone };

/** Callers are abroad: show the country code the tel: link dials ("+91 94942 63388"). */
function internationalNumber(phone: ContactPhone): string {
  if (phone.display.trim().startsWith("+")) return phone.display;
  return phone.e164.startsWith("+91") ? `+91 ${phone.display}` : phone.e164;
}

/**
 * The office WhatsApp button with a pre-filled message, both in the worker's language. A plain link (no hooks), so it
 * renders in the server help numbers and in the client confirmation of HelpRequestForm.
 */
export function OfficeWhatsAppLink({ e164, message, label, opensLabel }: { e164: string; message: string; label: string; opensLabel: string }) {
  return (
    <a href={whatsappHref(message, e164)} target="_blank" rel="noopener noreferrer" className={CONTACT_BUTTON_STYLES.whatsapp} data-testid="whatsapp-button">
      <WhatsAppIcon className="text-green-strong" />
      <span>{label}</span>
      <span className="sr-only"> {opensLabel}</span>
    </a>
  );
}

const LINK = "font-medium text-teal-strong underline underline-offset-4";

/**
 * The government help lines (tappable tel:, mailto: and https links), the Indian embassy and consulate websites for
 * the worker's country and, when `office` is given, the office phone and WhatsApp, each with its official source.
 * Presentational: the contacts are built on the server (help-lines.ts, office-contact.ts) and passed in. Official names
 * stay in English; the labels around them are translated.
 */
export function HelpNumbers({
  contacts,
  labels = HELP_NUMBERS_EN,
  office,
  whatsappMessage = "",
  headingLevel = "h2",
  id = "help-numbers",
  className,
}: {
  contacts: HelpContacts;
  labels?: HelpNumbersLabels;
  /** Omitted in the Command Centre, where staff read the numbers to the worker. */
  office?: OfficeContact;
  whatsappMessage?: string;
  headingLevel?: "h2" | "h3";
  id?: string;
  className?: string;
}) {
  const Heading = headingLevel;
  const newTab = <span className="sr-only"> {labels.newTab}</span>;
  return (
    <section aria-labelledby={`${id}-title`} className={cn("space-y-4 rounded-2xl border border-border bg-card p-5", className)} data-testid="help-numbers">
      <Heading id={`${id}-title`} className="font-heading text-lg font-semibold text-foreground">
        {labels.title}
      </Heading>
      <ul className="space-y-5">
        {contacts.lines.map((group) => (
          <li key={group.name} className="space-y-1.5">
            <p className="text-sm font-semibold text-foreground">{group.name}</p>
            <ul className="space-y-1 text-sm">
              {group.entries.map((entry) => (
                <li key={entry.text}>
                  {entry.href ? (
                    <a href={entry.href} className={LINK} {...(entry.href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>
                      {entry.text}
                      {entry.href.startsWith("https:") ? newTab : null}
                    </a>
                  ) : (
                    entry.text
                  )}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              <a href={group.source.url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">
                {formatLabel(labels.source, { label: group.source.label })}
                {newTab}
              </a>
            </p>
          </li>
        ))}
        {contacts.embassy ? (
          <li className="space-y-1.5">
            <p className="text-sm font-semibold text-foreground">{formatLabel(labels.embassy, { country: contacts.embassy.country })}</p>
            <ul className="space-y-1 text-sm">
              {contacts.embassy.links.map((link) => (
                <li key={link.url}>
                  <a href={link.url} target="_blank" rel="noopener noreferrer nofollow" className={cn(LINK, "inline-flex items-center gap-1")}>
                    {link.label}
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                    {newTab}
                  </a>
                </li>
              ))}
            </ul>
          </li>
        ) : null}
        {office ? (
          <li className="space-y-2">
            <p className="text-sm font-semibold text-foreground">{labels.office}</p>
            <p className="text-sm">
              <a href={telHref(office.phone.e164)} className={cn(LINK, "inline-flex items-center gap-1.5")}>
                <Phone aria-hidden="true" className="size-4" />
                {internationalNumber(office.phone)}
              </a>
            </p>
            <OfficeWhatsAppLink e164={office.whatsapp.e164} message={whatsappMessage} label={labels.whatsapp} opensLabel={labels.opensWhatsApp} />
          </li>
        ) : null}
      </ul>
    </section>
  );
}
