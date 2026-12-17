import { CalendarDays, Coins, Landmark, ShieldCheck, ThermometerSun } from "lucide-react";
import Link from "next/link";

import { intlLocale } from "@/components/jobs/labels";
import { publicLocaleProps } from "@/components/public/public-locale";
import { cn } from "@/lib/utils";
import { countryGuideFacts, COUNTRY_GUIDES_REVIEWED_ON } from "@/modules/country-guides/facts";
import { clockLabel, currencyName, dayLabel, monthDayLabel, regionName, weekdayList } from "@/modules/country-guides/format";
import { getCountryGuideT, guideMissions, guideSources } from "@/modules/country-guides/i18n";
import { getPublicRates } from "@/modules/offer-check/rates";
import { countryPath } from "@/modules/seo-landing/registry";
import type { CountryContent } from "@/modules/seo-landing/types";
import { filterLinks } from "@/modules/settings/feature-gate";
import { CURRENCY_CONVERTER_PATH } from "@/modules/worker-tools/registry";

import { GuideCard, GuideLanguageSwitch, OfficialAddress } from "./guide-parts";

const ANCHOR = "practical-guide";
const HEAT_TIPS = ["water", "shade", "clothes", "signs", "tell", "help"] as const;

/**
 * "Practical guide for <country>" on a Gulf country page (site.country_guides; the page checks the switch): the
 * weekend, money, heat safety and help from India, in English, Hindi or Telugu (`?lang=`, site.country_guides_languages).
 * Country rules appear only with their official source; otherwise the worker is told to ask the employer. Nothing is
 * stored. Renders nothing for a country without guide facts.
 */
export async function CountryPracticalGuide({ country, lang }: { country: CountryContent; lang?: string | string[] }) {
  const facts = countryGuideFacts(country.slug);
  if (!facts) return null;
  const [{ t, locale, languages }, rates, converter] = await Promise.all([
    getCountryGuideT(lang),
    getPublicRates(),
    filterLinks([{ href: CURRENCY_CONVERTER_PATH }]),
  ]);
  const intl = intlLocale(locale);
  const name = regionName(country.countryCode, intl);
  const converterOn = converter.length > 0 && rates.some((r) => r.currency === facts.currency);
  const missions = guideMissions(country);
  const { madad, emigrate } = guideSources();
  const external = t("external");
  const localeProps = publicLocaleProps(locale);
  const ask = <p className="font-medium">{t("askEmployer")}</p>;
  const source = (s: { label: string; url: string }) => (
    <p className="text-xs text-muted-foreground">
      {t("source")}: <OfficialAddress href={s.url} label={s.label} external={external} />
    </p>
  );

  return (
    <section id={ANCHOR} aria-labelledby={`${ANCHOR}-title`} lang={localeProps.lang} dir={localeProps.dir} className={cn("scroll-mt-24 py-12 sm:py-16", localeProps.className)} data-testid="country-practical-guide">
      <div className="container-page space-y-8">
        <header className="max-w-3xl space-y-3">
          <h2 id={`${ANCHOR}-title`} className="font-heading text-2xl font-bold text-navy sm:text-3xl">
            {t("title", { country: name })}
          </h2>
          <p className="text-muted-foreground">{t("intro", { country: name })}</p>
          {languages.length > 1 ? <GuideLanguageSwitch path={countryPath(country.slug)} anchor={ANCHOR} locale={locale} locales={languages} label={t("language.label")} /> : null}
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          <GuideCard id={`${ANCHOR}-weekend`} icon={CalendarDays} title={t("weekend.title")}>
            {facts.weekend ? (
              <>
                <p>{t("weekend.official", { days: weekdayList(facts.weekend.days, intl) })}</p>
                <p>{t("weekend.contract")}</p>
                {source(facts.weekend.source)}
              </>
            ) : (
              <>
                <p>{t("weekend.unknown")}</p>
                {ask}
              </>
            )}
          </GuideCard>

          <GuideCard id={`${ANCHOR}-money`} icon={Coins} title={t("money.title")}>
            <p className="font-medium">{t("money.currency", { name: currencyName(facts.currency, intl), code: facts.currency })}</p>
            <p>{t("money.check", { code: facts.currency })}</p>
            {converterOn ? (
              <p className="print:hidden">
                <Link href={`${CURRENCY_CONVERTER_PATH}?lang=${locale}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                  {t("money.converter")}
                </Link>
              </p>
            ) : null}
          </GuideCard>

          <GuideCard id={`${ANCHOR}-heat`} icon={ThermometerSun} title={t("heat.title")}>
            <p>{t("heat.intro")}</p>
            <ul className="list-disc space-y-1 ps-5">
              {HEAT_TIPS.map((tip) => (
                <li key={tip}>{t(`heat.tip.${tip}`)}</li>
              ))}
            </ul>
            {facts.middayBreak ? (
              <>
                <p className="font-medium">
                  {t("heat.rule", {
                    start: monthDayLabel(facts.middayBreak.start, intl),
                    end: monthDayLabel(facts.middayBreak.end, intl),
                    from: clockLabel(facts.middayBreak.from, intl),
                    until: clockLabel(facts.middayBreak.until, intl),
                  })}
                </p>
                {source(facts.middayBreak.source)}
              </>
            ) : (
              <>
                <p>{t("heat.unknown")}</p>
                {ask}
              </>
            )}
          </GuideCard>

          <GuideCard id={`${ANCHOR}-help`} icon={Landmark} title={t("help.title")}>
            <p>{t("help.intro")}</p>
            <ul className="space-y-3">
              {missions.map((m) => (
                <li key={m.url}>
                  <OfficialAddress href={m.url} label={t(m.kind === "embassy" ? "help.embassy" : "help.consulate", { city: m.city })} external={external} />
                </li>
              ))}
              <li>
                <OfficialAddress href={madad.url} label={t("help.madad")} external={external} />
              </li>
              <li>
                <OfficialAddress href={emigrate.url} label={t("help.emigrate")} external={external} />
              </li>
            </ul>
            <p className="text-muted-foreground">{t("help.paper")}</p>
          </GuideCard>
        </div>

        <p className="flex max-w-3xl items-start gap-2 text-base font-medium text-foreground" data-testid="country-guide-never-pay">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
          {t("neverPay")}
        </p>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("reviewed", { date: dayLabel(COUNTRY_GUIDES_REVIEWED_ON, intl) })}</p>
      </div>
    </section>
  );
}
