import { ArrowRight, BookOpen, Info, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { Flashcards } from "@/components/public/work-english/flashcards";
import { TradePicker } from "@/components/public/work-english/trade-picker";
import { WordGroupSection } from "@/components/public/work-english/word-table";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { practiceTestsIndexPath } from "@/modules/practice-tests/content";
import { prepGuidePath } from "@/modules/prep-guide/content";
import { tradeBySlug, tradePath } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, filterLinks, requireFeature } from "@/modules/settings/feature-gate";
import { ENGLISH_FOR_WORK_PATH, groupsFor, isWorkEnglishTrade, WORK_ENGLISH_TRADES, type TradeSlug } from "@/modules/work-english/content";
import { flashcardLabels, getWorkEnglishT, wordTableLabels } from "@/modules/work-english/i18n";
import { canonicalToolsPath, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

const ROOT_ID = "english-for-work";
/** On paper the word tables print whole (no scroll box) and rows are kept together; the hub rules do the rest. */
const TABLE_PRINT_CSS = `@media print {
  #${ROOT_ID} [data-slot="table-container"] { overflow: visible !important; }
  #${ROOT_ID} tr { break-inside: avoid; }
}`;

/** The settings home bounds (5 to 50), applied again so a stored value outside them cannot break a round. */
function roundSize(value: number): number {
  return Number.isFinite(value) ? Math.min(50, Math.max(5, Math.round(value))) : 10;
}

function tradeName(slug: TradeSlug): string {
  return tradeBySlug(slug)?.name ?? slug;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkEnglishT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.title"), description: t("meta.description"), path: canonicalToolsPath(ENGLISH_FOR_WORK_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(ENGLISH_FOR_WORK_PATH, absoluteUrl) } };
}

/**
 * /tools/english-for-work (site.work_english): English words and short phrases for safety, every day at work and each
 * trade, with the Hindi and Telugu meaning, printable; flashcard practice while site.work_english_flashcards is on.
 * `?lang=en|hi|te` sets the page language (the tables always show all three); `?trade=<slug>` shows one trade with the
 * safety and everyday words (an unknown slug shows every group). Public, no form, nothing stored.
 */
export default async function EnglishForWorkPage({ searchParams }: Props) {
  await requireFeature("site.work_english");
  const params = await searchParams;
  const rawTrade = Array.isArray(params.trade) ? params.trade[0] : params.trade;
  const trade = isWorkEnglishTrade(rawTrade) ? rawTrade : null;
  const [{ t, locale }, on, perRound] = await Promise.all([getWorkEnglishT(params.lang), enabledFeatures(), getSetting("work_english.flashcards_per_round")]);

  const groups = groupsFor(trade);
  const words = groups.flatMap((g) => g.words);
  const shownTrades = groups.flatMap((g) => (g.trade ? [g.trade] : []));
  const [jobLinks, moreLinks] = await Promise.all([
    filterLinks(shownTrades.map((slug) => ({ slug, href: tradePath(slug) }))),
    filterLinks([
      { href: practiceTestsIndexPath(locale), label: t("more.practice") },
      { href: prepGuidePath(locale), label: t("more.prepare") },
      { href: `${WORKER_TOOLS_PATH}?lang=${locale}`, label: t("more.all") },
    ]),
  ]);
  const jobHref = new Map(jobLinks.map((l) => [l.slug, l.href]));
  const hubOn = on.has("site.worker_tools");
  const cardsOn = on.has("site.work_english_flashcards");
  const tradeIconsOn = on.has("site.trade_icons_english");
  const url = absoluteUrl(canonicalToolsPath(ENGLISH_FOR_WORK_PATH, locale));
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const pageHref = `${ENGLISH_FOR_WORK_PATH}?lang=${locale}`;
  const tableLabels = wordTableLabels(t);
  const pickerLinks = [
    { key: "all", href: pageHref, label: t("picker.all"), current: trade === null },
    ...WORK_ENGLISH_TRADES.map((slug) => ({ key: slug, href: `${pageHref}&trade=${slug}`, label: tradeName(slug), current: trade === slug })),
  ];

  return (
    <div id={ROOT_ID} {...publicLocaleProps(locale)}>
      <style>{`${toolsPrintCss(ROOT_ID)}\n${TABLE_PRINT_CSS}`}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumbHome"), url: absoluteUrl("/") },
            ...(hubOn ? [{ name: t("hubBreadcrumb"), url: absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale)) }] : []),
            { name: t("breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("title"), description: t("meta.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("eyebrow")}
        title={t("title")}
        intro={
          <>
            <p>{t("intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("privacy")}</p>
          </>
        }
        meta={<span>{t("count", { words: words.length, groups: groups.length })}</span>}
        breadcrumbs={[{ label: t("breadcrumbHome"), href: "/" }, ...(hubOn ? [{ label: t("hubBreadcrumb"), href: hubHref }] : []), { label: t("breadcrumb") }]}
        actions={<PrintButton label={t("print")} />}
        after={<LanguageSwitch path={ENGLISH_FOR_WORK_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={t("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-12">
          <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="work-english-never-pay">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
            {t("neverPay")}
          </p>

          <section aria-labelledby="work-english-how" className="rounded-3xl border border-border bg-white p-6 sm:p-8" data-print="hide">
            <h2 id="work-english-how" className="flex items-center gap-2 font-heading text-xl font-semibold text-navy">
              <BookOpen aria-hidden="true" className="size-5 text-teal-strong" />
              {t("howTo.title")}
            </h2>
            <ol className="mt-4 list-decimal space-y-2 ps-5 leading-relaxed text-foreground/85">
              <li>{t("howTo.1")}</li>
              <li>{t("howTo.2")}</li>
              <li>{t("howTo.3")}</li>
            </ol>
          </section>

          <TradePicker title={t("picker.title")} hint={t("picker.hint")} links={pickerLinks} />

          {cardsOn && words.length > 0 ? <Flashcards key={trade ?? "all"} words={words.map(({ id, english, hi, te, sayHi, sayTe }) => ({ id, english, hi, te, sayHi, sayTe }))} perRound={roundSize(perRound)} labels={flashcardLabels(t)} /> : null}

          {words.length > 0 ? (
            groups.map((g) => {
              const name = g.trade ? tradeName(g.trade) : null;
              const jobs = g.trade ? jobHref.get(g.trade) : undefined;
              return (
                <WordGroupSection
                  key={g.id}
                  id={g.id}
                  title={name ?? t(`group.${g.id}.title`)}
                  text={name ? t("group.trade.text", { trade: name }) : t(`group.${g.id}.text`)}
                  words={g.words}
                  labels={tableLabels}
                  link={name && jobs ? { href: jobs, label: t("group.trade.jobs", { trade: name }) } : null}
                  tradeSlug={tradeIconsOn ? g.trade : null}
                />
              );
            })
          ) : (
            <p className="rounded-3xl border border-dashed border-border bg-white p-6 text-base text-muted-foreground" data-testid="work-english-empty">
              {t("empty")}
            </p>
          )}

          <p className="flex max-w-3xl items-start gap-2 rounded-2xl bg-white p-4 text-sm text-muted-foreground" data-testid="work-english-note">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{t("note")}</span>
          </p>

          {moreLinks.length > 0 ? (
            <nav aria-labelledby="work-english-more" className="rounded-3xl border border-border bg-white p-6" data-print="hide">
              <h2 id="work-english-more" className="font-heading text-lg font-semibold text-navy">
                {t("more.title")}
              </h2>
              <ul className="mt-3 space-y-2 text-sm">
                {moreLinks.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="inline-flex min-h-11 items-center gap-1.5 font-medium text-teal-strong underline-offset-4 hover:underline">
                      {l.label}
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </section>
    </div>
  );
}
