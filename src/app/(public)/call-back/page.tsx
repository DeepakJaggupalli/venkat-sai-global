import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { intlLocale } from "@/components/jobs/labels";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { CallButton, CONTACT_BUTTON_STYLES, WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { buildPageMetadata } from "@/components/public/server";
import { CALLBACK_TOPICS } from "@/db/schema/callback-requests";
import { absoluteUrl } from "@/lib/env";
import { sp, type SearchParams } from "@/lib/http";
import { CALLBACK_LOCALES, callbackFormLabels, canonicalCallbackPath, getCallbackT } from "@/modules/callbacks/i18n";
import { CALLBACK_PATH, clampKeepDays } from "@/modules/callbacks/rules";
import { getSetting } from "@/modules/settings";
import { filterLinks, requireFeature } from "@/modules/settings/feature-gate";

import { CallbackForm } from "./_components/callback-form";
import { customFieldsSlot } from "@/modules/form-fields/slot";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getCallbackT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.title"), description: t("meta.description"), path: canonicalCallbackPath(locale) });
  const languages = Object.fromEntries(CALLBACK_LOCALES.map((code) => [code, absoluteUrl(canonicalCallbackPath(code))]));
  return { ...metadata, alternates: { ...metadata.alternates, languages: { ...languages, "x-default": absoluteUrl(CALLBACK_PATH) } } };
}

/** `?from=` is the page the link was on (a relative path only); `?topic=` preselects the topic. */
function parseParams(params: SearchParams) {
  const from = sp(params, "from")?.trim().slice(0, 300) ?? null;
  const topic = sp(params, "topic");
  return {
    sourcePage: from && from.startsWith("/") && !from.startsWith("//") ? from : null,
    topic: (CALLBACK_TOPICS as readonly string[]).includes(topic ?? "") ? (topic as (typeof CALLBACK_TOPICS)[number]) : null,
  };
}

/**
 * /call-back (site.callbacks): anyone can ask our office to phone them at a chosen time, in English, Hindi or Telugu,
 * without an account. Linked from the footer, the contact page and job and requirement pages (`?from=`, `?topic=`).
 */
export default async function CallBackPage({ searchParams }: Props) {
  await requireFeature("site.callbacks");
  const params = await searchParams;
  const { t, locale } = await getCallbackT(params.lang);
  const { sourcePage, topic } = parseParams(params);
  const [keepDays, links] = await Promise.all([
    getSetting("callbacks.keep_days"),
    filterLinks([
      { key: "contact", href: "/contact" },
      { key: "safe", href: "/safe-recruitment" },
    ]),
  ]);

  return (
    <div {...publicLocaleProps(locale)}>
      <PageHero
        eyebrow={t("hero.eyebrow")}
        title={t("hero.title")}
        intro={<p>{t("hero.intro")}</p>}
        breadcrumbs={[{ label: t("breadcrumbHome"), href: "/" }, { label: t("breadcrumb") }]}
        after={<LanguageSwitch path={CALLBACK_PATH} locale={locale} locales={CALLBACK_LOCALES} label={t("languageSwitch")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0">
            <CallbackForm
              labels={callbackFormLabels(t, clampKeepDays(keepDays))}
              locale={locale}
              intlLocale={intlLocale(locale)}
              sourcePage={sourcePage}
              defaultTopic={topic}
              defaultLanguage={locale}
              customFields={await customFieldsSlot("callback", locale)}
            />
          </div>

          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label={t("aside.otherTitle")}>
            <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="callback-free">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              {t("hero.free")}
            </p>
            <section aria-labelledby="callback-how-title" className="rounded-3xl border border-border bg-white p-6">
              <h2 id="callback-how-title" className="font-heading text-lg font-semibold text-foreground">
                {t("aside.howTitle")}
              </h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-foreground">
                <li>{t("aside.how1")}</li>
                <li>{t("aside.how2")}</li>
                <li>{t("aside.how3")}</li>
              </ol>
            </section>
            <section aria-labelledby="callback-other-title" className="space-y-3 rounded-3xl border border-border bg-white p-6">
              <h2 id="callback-other-title" className="font-heading text-lg font-semibold text-foreground">
                {t("aside.otherTitle")}
              </h2>
              <div className="flex flex-col gap-3">
                <CallButton label={t("aside.call")} className={CONTACT_BUTTON_STYLES.outline} />
                <WhatsAppButton message={t("aside.whatsappMessage")} label={t("aside.whatsapp")} />
              </div>
              <ul className="space-y-2 pt-1 text-sm">
                {links.map((l) => (
                  <li key={l.key}>
                    <Link href={l.href} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                      {t(`aside.${l.key}`)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </section>
    </div>
  );
}
