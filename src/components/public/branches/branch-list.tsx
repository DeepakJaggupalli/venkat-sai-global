import { Mail, MapPin, MapPinned, Phone } from "lucide-react";

import { DEFAULT_WHATSAPP_MESSAGE, WhatsAppIcon } from "@/components/public/contact-links";
import { mailtoHref, telHref, whatsappHref } from "@/config/contact";
import { cn } from "@/lib/utils";
import type { ContactBranch } from "@/modules/branches/queries";

const LINK = "inline-flex min-h-11 items-center gap-2 rounded-sm text-sm text-foreground underline-offset-4 hover:underline sm:min-h-0";

/**
 * Our branches on the contact page (site.branch_contact): each active branch marked for it, with its address and the
 * office phone, WhatsApp, email and map link it has. English like the rest of /contact. Office details only.
 */
export function BranchList({ heading, branches, className }: { heading: string; branches: ContactBranch[]; className?: string }) {
  return (
    <section aria-labelledby="contact-branches-title" className={cn("card-surface rounded-3xl p-6", className)} data-testid="contact-branches">
      <h2 id="contact-branches-title" className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground">
        <MapPinned className="size-5 text-teal-strong" aria-hidden="true" />
        {heading}
      </h2>
      <ul role="list" className="mt-4 divide-y divide-border">
        {branches.map((b) => (
          <li key={b.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
            <h3 className="font-semibold text-foreground">
              {b.name}
              {b.isMain ? <span className="font-normal text-muted-foreground"> (main office)</span> : null}
            </h3>
            <address className="flex items-start gap-2 text-sm leading-6 text-foreground not-italic">
              <MapPin className="mt-1 size-4 shrink-0 text-teal-strong" aria-hidden="true" />
              <span className="whitespace-pre-line">
                {b.address}
                {b.city && !b.address.toLowerCase().includes(b.city.toLowerCase()) ? `, ${b.city}` : ""}
              </span>
            </address>
            <div className="flex flex-col gap-x-4 sm:flex-row sm:flex-wrap">
              {b.phone ? (
                <a href={telHref(b.phone.e164)} className={cn(LINK, "tabular-nums")}>
                  <Phone className="size-4 text-teal-strong" aria-hidden="true" />
                  <span className="sr-only">Call {b.name}: </span>
                  {b.phone.display}
                </a>
              ) : null}
              {b.whatsapp ? (
                <a href={whatsappHref(DEFAULT_WHATSAPP_MESSAGE, b.whatsapp.e164)} target="_blank" rel="noopener noreferrer" className={cn(LINK, "tabular-nums")}>
                  <WhatsAppIcon className="size-4 text-green-strong" />
                  <span className="sr-only">WhatsApp {b.name}: </span>
                  {b.whatsapp.display}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : null}
              {b.email ? (
                <a href={mailtoHref(b.email)} className={cn(LINK, "break-all")}>
                  <Mail className="size-4 shrink-0 text-teal-strong" aria-hidden="true" />
                  {b.email}
                </a>
              ) : null}
              {b.mapUrl ? (
                <a href={b.mapUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
                  <MapPinned className="size-4 text-teal-strong" aria-hidden="true" />
                  Map<span className="sr-only"> of {b.name} (opens in a new tab)</span>
                </a>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
