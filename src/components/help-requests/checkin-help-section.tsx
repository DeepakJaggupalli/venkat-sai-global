import { Siren } from "lucide-react";

import type { Locale } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { sendHelpFromCheckinAction } from "@/modules/help-requests/actions";
import { helpContactsFor } from "@/modules/help-requests/help-lines";
import { getCheckinHelpContext } from "@/modules/help-requests/queries";
import { orderCountryOptions, sentAgo } from "@/modules/help-requests/rules";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { HelpNumbers } from "./help-numbers";
import { HelpRequestForm } from "./help-request-form";
import { getOfficeContact } from "./office-contact";
import { helpWhatsappMessage, workerHelpLabels, workerHelpT } from "./worker-labels";

/**
 * "I need help" on the worker's private check-in page: a collapsed full-width red button at the top (open while a
 * request is open), the one-tap form and the help numbers. In the page's language (`locale`), else the saved one.
 * Hidden while ops.help_requests is off; the page itself needs ops.worker_checkins.
 */
export async function CheckinHelpSection({ code, locale }: { code: string; locale?: Locale }) {
  if (!(await featureOn("ops.help_requests"))) return null;
  const ctx = await getCheckinHelpContext(code);
  if (!ctx) return null;
  const lang = locale ?? (await getLocale());
  const t = workerHelpT(lang);
  const labels = workerHelpLabels(t, { phoneLast4: ctx.phoneLast4 });
  const [options, office] = await Promise.all([countryOptions(), getOfficeContact()]);
  const countries = orderCountryOptions(options);
  const open = ctx.openRequest;

  return (
    <details open={Boolean(open)} lang={lang} className="rounded-3xl border border-danger-strong/30 bg-white" data-testid="help-section">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-center gap-2 rounded-3xl bg-danger-strong px-6 text-lg font-semibold text-white hover:bg-danger-strong/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Siren aria-hidden="true" className="size-5" />
        {t("checkin.button")}
      </summary>
      <div className="space-y-5 p-5">
        <div className="space-y-1">
          <h2 className="font-display text-xl text-foreground">{t("checkin.title")}</h2>
          <p className="text-muted-foreground">{t("checkin.intro")}</p>
        </div>
        {open ? (
          <div className="space-y-1 rounded-2xl bg-info-soft p-4" data-testid="help-open-request">
            <p className="font-semibold text-foreground">{t("open.title", { code: open.code })}</p>
            <p className="text-sm text-foreground">{open.status === "open" ? t("open.waiting", { time: sentAgo(open.createdAt, new Date(), lang) }) : t("open.working")}</p>
          </div>
        ) : null}
        <HelpRequestForm action={sendHelpFromCheckinAction} hidden={{ code, locale: lang }} labels={labels.form} countries={countries} defaultCountry={ctx.countryCode} officeWhatsapp={office.whatsapp.e164} headingLevel="h3" />
        <HelpNumbers contacts={helpContactsFor(ctx.countryCode)} labels={labels.numbers} office={office} whatsappMessage={helpWhatsappMessage(t, open?.code)} headingLevel="h3" id="checkin-help-numbers" />
      </div>
    </details>
  );
}
