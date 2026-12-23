import { LifeBuoy } from "lucide-react";

import { HelpNumbers } from "@/components/help-requests/help-numbers";
import { getOfficeContact } from "@/components/help-requests/office-contact";
import { helpWhatsappMessage, workerHelpLabels, workerHelpT } from "@/components/help-requests/worker-labels";
import type { Locale } from "@/i18n/config";
import { careExtraContacts } from "@/modules/checkins/care";
import { careTranslator } from "@/modules/checkins/i18n";
import { helpContactsFor, helpLineEntry } from "@/modules/help-requests/help-lines";
import { featureOn } from "@/modules/settings/feature-gate";

import { CARE_CONTACTS_ID } from "./labels";

const LINK = "font-medium text-teal-strong underline underline-offset-4";

/**
 * Help while abroad, on a care check-in page: our own help line from Settings (care.extra_contacts, only when set) and
 * the official contacts (Government of India help lines incl. MADAD, the Indian embassy and consulate for the
 * worker's country) from the sourced content in help-lines.ts; nothing is typed here. The office numbers are added
 * only while the "I need help" section (which shows them) is switched off.
 */
export async function CareHelpContacts({ countryCode, locale }: { countryCode: string | null; locale: Locale }) {
  const [extra, helpOn] = await Promise.all([careExtraContacts(), featureOn("ops.help_requests")]);
  const care = careTranslator(locale);
  const t = workerHelpT(locale);
  const { numbers } = workerHelpLabels(t, { phoneLast4: null });
  const office = helpOn ? undefined : await getOfficeContact();
  return (
    <section id={CARE_CONTACTS_ID} aria-labelledby={`${CARE_CONTACTS_ID}-title`} lang={locale} className="scroll-mt-24 space-y-4 rounded-3xl border border-border bg-white p-5" data-testid="care-help-contacts">
      <div className="space-y-1">
        <h2 id={`${CARE_CONTACTS_ID}-title`} className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <LifeBuoy aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
          {care("contacts.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{care("contacts.intro")}</p>
      </div>
      {extra.length ? (
        <div className="space-y-1.5" data-testid="care-extra-contacts">
          <p className="text-sm font-semibold text-foreground">{care("contacts.extra")}</p>
          <ul className="space-y-1 text-sm">
            {extra.map((line) => {
              const entry = helpLineEntry(line);
              return (
                <li key={line}>
                  {entry.href ? (
                    <a href={entry.href} className={LINK} {...(entry.href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>
                      {entry.text}
                      {entry.href.startsWith("https:") ? <span className="sr-only"> {numbers.newTab}</span> : null}
                    </a>
                  ) : (
                    entry.text
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <HelpNumbers contacts={helpContactsFor(countryCode)} labels={numbers} office={office} whatsappMessage={helpWhatsappMessage(t, null)} headingLevel="h3" id={`${CARE_CONTACTS_ID}-numbers`} />
    </section>
  );
}
