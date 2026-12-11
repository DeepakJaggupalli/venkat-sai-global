import { FileCheck2 } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DEFAULT_LOCALE, isLocale, type PublicLocale } from "@/i18n/config";
import { offerCheckT } from "@/modules/offer-check/i18n";
import { offerCheckHref } from "@/modules/offer-check/rules";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * "Got a job offer? Check it before you sign": points to /check-my-offer in the page language. Shown on
 * /safe-recruitment; Odia and Arabic pages get the English text (offer-check exists in English, Hindi and Telugu
 * only), marked as English. Renders nothing while site.offer_check is off.
 */
export async function OfferCheckCallout({ locale }: { locale: PublicLocale }) {
  if (await featureOff("site.offer_check")) return null;
  const lang = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const t = offerCheckT(lang);

  return (
    <section
      aria-labelledby="offer-check-callout-title"
      lang={lang === locale ? undefined : lang}
      dir={lang === locale ? undefined : "ltr"}
      className="rounded-xl border border-teal/40 bg-teal-soft/30 p-6 sm:p-8"
      data-testid="offer-check-callout"
    >
      <h2 id="offer-check-callout-title" className="flex items-center gap-3 font-heading text-xl font-semibold text-navy sm:text-2xl">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal-strong [&_svg]:size-5" aria-hidden="true">
          <FileCheck2 />
        </span>
        {t("callout.title")}
      </h2>
      <p className="mt-4 text-base leading-7">{t("callout.body")}</p>
      <div className="mt-5">
        <Button asChild>
          <Link href={offerCheckHref(lang)}>
            <FileCheck2 aria-hidden="true" />
            {t("callout.cta")}
          </Link>
        </Button>
      </div>
    </section>
  );
}
