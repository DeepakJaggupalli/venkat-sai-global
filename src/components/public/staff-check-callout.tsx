import { BadgeCheck, Flag } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DEFAULT_LOCALE, isLocale, translate, type PublicLocale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { featureOff } from "@/modules/settings/feature-gate";
import { verifyStaffHref } from "@/modules/staff-check/links";

/**
 * "Did someone contact you in our name?" — points to /verify-staff (check a number, report a fake job or agent).
 * Shown on /safe-recruitment in the page language; Odia and Arabic pages get the English text (staff-check exists in
 * English, Hindi and Telugu only), marked as English. Renders nothing while site.staff_check is off.
 */
export async function StaffCheckCallout({ locale }: { locale: PublicLocale }) {
  if (await featureOff("site.staff_check")) return null;
  const lang = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const t = (key: string) => translate(MESSAGES[lang]["staff-check"], MESSAGES[DEFAULT_LOCALE]["staff-check"], key, undefined, lang);

  return (
    <section
      aria-labelledby="staff-check-callout-title"
      lang={lang === locale ? undefined : lang}
      dir={lang === locale ? undefined : "ltr"}
      className="rounded-xl border border-teal/40 bg-teal-soft/30 p-6 sm:p-8"
      data-testid="staff-check-callout"
    >
      <h2 id="staff-check-callout-title" className="flex items-center gap-3 font-heading text-xl font-semibold text-navy sm:text-2xl">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal-strong [&_svg]:size-5" aria-hidden="true">
          <BadgeCheck />
        </span>
        {t("callout.title")}
      </h2>
      <p className="mt-4 text-base leading-7">{t("callout.body")}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button asChild>
          <Link href={verifyStaffHref(lang, "check")}>
            <BadgeCheck aria-hidden="true" />
            {t("callout.check")}
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={verifyStaffHref(lang, "report")}>
            <Flag aria-hidden="true" />
            {t("callout.report")}
          </Link>
        </Button>
      </div>
    </section>
  );
}
