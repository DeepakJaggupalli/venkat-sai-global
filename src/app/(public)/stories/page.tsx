import { MessageSquareQuote, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { buildPageMetadata } from "@/components/public/server";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { StoryCard } from "@/components/worker-stories/story-card";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/i18n/config";
import { absoluteUrl } from "@/lib/env";
import { sp as pick, type SearchParams } from "@/lib/http";
import { COUNTRIES } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { linkAllowed, requireFeature } from "@/modules/settings/feature-gate";
import { getStoryT, storyCardLabels } from "@/modules/worker-stories/i18n";
import { isTradePageSlug, tradePageOptions } from "@/modules/worker-stories/placement";
import { countPublicStories, listPublicStories, storiesPage } from "@/modules/worker-stories/queries";
import { STORIES_PATH, TALENT_STORY_PATH } from "@/modules/worker-stories/rules";
import { publicStoryFiltersSchema } from "@/modules/worker-stories/schemas";

type Props = { searchParams: Promise<SearchParams> };

const SELECT =
  "h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-56";

const canonicalPath = (locale: Locale) => (locale === DEFAULT_LOCALE ? STORIES_PATH : `${STORIES_PATH}?lang=${locale}`);

/** ?trade= (a trade page slug) and ?country= (a country with a country page); anything else is ignored. */
function readFilters(params: SearchParams): { trade?: string; country?: string } {
  const parsed = publicStoryFiltersSchema.parse({ trade: pick(params, "trade"), country: pick(params, "country") });
  return {
    trade: isTradePageSlug(parsed.trade) ? parsed.trade : undefined,
    country: COUNTRIES.some((c) => c.countryCode === parsed.country) ? parsed.country : undefined,
  };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const { t, locale } = await getStoryT(params.lang);
  const filters = readFilters(params);
  const page = Number(pick(params, "page") ?? "1");
  const total = await countPublicStories();
  const metadata = buildPageMetadata({
    title: t("public.meta.title"),
    description: t("public.meta.description"),
    path: canonicalPath(locale),
    noindex: total === 0 || Boolean(filters.trade || filters.country) || page > 1,
  });
  const languages = Object.fromEntries(LOCALES.map((code) => [code, absoluteUrl(canonicalPath(code))]));
  return { ...metadata, alternates: { ...metadata.alternates, languages: { ...languages, "x-default": absoluteUrl(STORIES_PATH) } } };
}

/**
 * /stories (site.worker_stories): stories from workers we placed, in their own words, shown only after the worker
 * allowed it and staff approved and placed it here. English, Hindi and Telugu page text (`?lang=`); the stories show
 * as written. Filters by trade page and country. No ratings, counts or Review structured data; an honest empty state.
 */
export default async function StoriesPage({ searchParams }: Props) {
  await requireFeature("site.worker_stories");
  const params = await searchParams;
  const { t, locale } = await getStoryT(params.lang);
  const filters = readFilters(params);
  const filtered = Boolean(filters.trade || filters.country);
  const [list, safeLink, shareLink] = await Promise.all([
    listPublicStories(storiesPage(Number(pick(params, "page") ?? "1")), filters),
    linkAllowed("/safe-recruitment"),
    linkAllowed(TALENT_STORY_PATH),
  ]);
  const labels = storyCardLabels(t);
  const url = absoluteUrl(canonicalPath(locale));
  const keep: SearchParams = { ...(locale === DEFAULT_LOCALE ? {} : { lang: locale }), ...(filters.trade ? { trade: filters.trade } : {}), ...(filters.country ? { country: filters.country } : {}) };

  return (
    <div lang={locale} data-testid="stories-page">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("public.breadcrumbHome"), url: absoluteUrl("/") },
            { name: t("public.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("public.title"), description: t("public.meta.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("public.eyebrow")}
        title={t("public.title")}
        intro={
          <>
            <p>{t("public.intro")}</p>
            <p className="mt-3 font-medium text-foreground" data-testid="stories-honesty">
              {t("public.honesty")}
            </p>
          </>
        }
        breadcrumbs={[{ label: t("public.breadcrumbHome"), href: "/" }, { label: t("public.breadcrumb") }]}
        after={<LanguageSwitch path={STORIES_PATH} locale={locale} locales={LOCALES} label={t("language")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-8">
          <p className="flex flex-wrap items-center gap-2 text-base font-medium text-foreground">
            <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
            {t("public.noFees")}
            {safeLink ? (
              <Link href="/safe-recruitment" className="font-semibold text-teal-strong underline underline-offset-4">
                {t("public.noFeesLink")}
              </Link>
            ) : null}
          </p>

          <form method="get" action={STORIES_PATH} aria-label={t("public.filters.label")} className="flex flex-col gap-4 rounded-2xl border border-border bg-white p-4 sm:flex-row sm:items-end" data-testid="stories-filters">
            {locale === DEFAULT_LOCALE ? null : <input type="hidden" name="lang" value={locale} />}
            <div className="space-y-1.5">
              <label htmlFor="stories-trade" className="text-sm font-semibold text-foreground">
                {t("public.filters.trade")}
              </label>
              <select id="stories-trade" name="trade" defaultValue={filters.trade ?? ""} className={SELECT}>
                <option value="">{t("public.filters.all")}</option>
                {tradePageOptions().map((o) => (
                  <option key={o.slug} value={o.slug}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="stories-country" className="text-sm font-semibold text-foreground">
                {t("public.filters.country")}
              </label>
              <select id="stories-country" name="country" defaultValue={filters.country ?? ""} className={SELECT}>
                <option value="">{t("public.filters.all")}</option>
                {COUNTRIES.map((c) => (
                  <option key={c.countryCode} value={c.countryCode}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {t("public.filters.apply")}
            </button>
            {filtered ? (
              <Link href={canonicalPath(locale)} className="inline-flex min-h-11 items-center text-sm font-semibold text-foreground underline underline-offset-4">
                {t("public.filters.clear")}
              </Link>
            ) : null}
          </form>

          {list.items.length ? (
            <>
              {/* Headings in order: the cards' names are h3. */}
              <h2 id="stories-list-title" className="sr-only">
                {t("public.breadcrumb")}
              </h2>
              <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3" aria-labelledby="stories-list-title">
                {list.items.map((story) => (
                  <li key={story.id}>
                    <StoryCard story={story} labels={labels} locale={locale} />
                  </li>
                ))}
              </ul>
              <Pagination
                pathname={STORIES_PATH}
                searchParams={keep}
                page={list.page}
                pageCount={list.pageCount}
                label={t("public.pagination")}
                labels={{ previous: t("public.previous"), next: t("public.next"), page: (page, count) => t("public.pageOf", { page, count }) }}
              />
            </>
          ) : (
            <EmptyState
              icon={<MessageSquareQuote />}
              titleAs="h2"
              title={filtered ? t("public.empty.filtered") : t("public.empty.title")}
              description={t("public.empty.text")}
              primaryAction={filtered ? { label: t("public.filters.clear"), href: canonicalPath(locale) } : undefined}
            />
          )}

          {shareLink ? (
            <aside aria-labelledby="stories-share-title" className="rounded-3xl border border-border bg-white p-6" data-testid="stories-share">
              <h2 id="stories-share-title" className="font-heading text-lg font-semibold text-foreground">
                {t("public.share.title")}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("public.share.text")}</p>
              <Link
                href={TALENT_STORY_PATH}
                className="mt-4 inline-flex min-h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {t("public.share.button")}
              </Link>
            </aside>
          ) : null}
        </div>
      </section>
    </div>
  );
}
