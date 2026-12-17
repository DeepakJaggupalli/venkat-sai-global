import { ChevronDown, CircleHelp, MessageCircleQuestionMark, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { EmptyState } from "@/components/shared/empty-state";
import { WORKER_QUESTION_TOPICS, type WorkerQuestionTopic } from "@/db/schema/worker-questions";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { breadcrumbJsonLd, faqJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { WORKER_QUESTIONS_PATH, WORKER_QUESTIONS_PUBLIC_PATH } from "@/modules/worker-questions/constants";
import { canonicalPublicPath, getPublicQuestionsT, WORKER_QUESTIONS_LOCALES } from "@/modules/worker-questions/i18n";
import { listPublishedQuestions, type PublishedQuestion } from "@/modules/worker-questions/queries";
import { publicWording } from "@/modules/worker-questions/rules";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getPublicQuestionsT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.title"), description: t("meta.description"), path: canonicalPublicPath(locale) });
  const languages = Object.fromEntries(WORKER_QUESTIONS_LOCALES.map((code) => [code, absoluteUrl(canonicalPublicPath(code))]));
  return { ...metadata, alternates: { ...metadata.alternates, languages: { ...languages, "x-default": absoluteUrl(WORKER_QUESTIONS_PUBLIC_PATH) } } };
}

/** Published questions grouped by topic in the fixed topic order (empty topics left out). */
function groupByTopic(items: PublishedQuestion[]): { topic: WorkerQuestionTopic; items: PublishedQuestion[] }[] {
  return WORKER_QUESTION_TOPICS.map((topic) => ({ topic, items: items.filter((q) => q.topic === topic) })).filter((g) => g.items.length > 0);
}

const LINK = "font-semibold text-teal-strong underline-offset-4 hover:underline";

/**
 * /faqs/workers (site.worker_questions; parents content.faqs and ops.worker_questions): questions workers asked,
 * as rewritten and published by staff, grouped by topic. English, Hindi and Telugu (`?lang=`); a question without
 * staff-typed wording in the reader's language shows in English with a note. FAQPage data uses the English copy.
 */
export default async function WorkerQuestionsPublicPage({ searchParams }: Props) {
  await requireFeature("site.worker_questions");
  const { t, locale } = await getPublicQuestionsT((await searchParams).lang);
  const [items, askOn] = await Promise.all([listPublishedQuestions(), featureOn("talent.worker_questions")]);
  const groups = groupByTopic(items);
  const url = absoluteUrl(canonicalPublicPath(locale));
  const faqData = faqJsonLd(items.map((q) => ({ question: q.publicQuestion, answer: q.publicAnswer })));

  return (
    <div {...publicLocaleProps(locale)}>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumbHome"), url: absoluteUrl("/") },
            { name: t("breadcrumbFaqs"), url: absoluteUrl("/faqs") },
            { name: t("breadcrumb"), url },
          ]),
          ...(faqData ? [faqData] : []),
        ]}
      />
      <PageHero
        eyebrow={t("hero.eyebrow")}
        title={t("hero.title")}
        intro={<p>{t("hero.intro")}</p>}
        breadcrumbs={[{ label: t("breadcrumbHome"), href: "/" }, { label: t("breadcrumbFaqs"), href: "/faqs" }, { label: t("breadcrumb") }]}
        after={<LanguageSwitch path={WORKER_QUESTIONS_PUBLIC_PATH} locale={locale} locales={WORKER_QUESTIONS_LOCALES} label={t("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page max-w-4xl space-y-10">
          {locale !== "en" && groups.length ? <p className="text-sm text-muted-foreground">{t("public.typedByStaff")}</p> : null}

          {groups.length > 1 ? (
            <nav aria-labelledby="worker-questions-topics" className="space-y-3">
              <h2 id="worker-questions-topics" className="text-sm font-semibold text-foreground">
                {t("public.topics")}
              </h2>
              <ul className="flex flex-wrap gap-2 text-sm">
                {groups.map((g) => (
                  <li key={g.topic}>
                    <a href={`#topic-${g.topic}`} className="inline-flex min-h-9 items-center rounded-full border border-border bg-white px-3 font-medium text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                      {t(`topic.${g.topic}`)} ({g.items.length})
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          {groups.length ? (
            groups.map((g) => (
              <section key={g.topic} aria-labelledby={`topic-${g.topic}`} className="space-y-4">
                <h2 id={`topic-${g.topic}`} className="scroll-mt-24 font-heading text-2xl font-semibold text-navy">
                  {t(`topic.${g.topic}`)}
                </h2>
                <div className="divide-y divide-border rounded-xl border border-border/80 bg-card">
                  {g.items.map((q) => {
                    const w = publicWording(q, locale);
                    return (
                      <details key={q.id} id={`q-${q.id}`} className="group scroll-mt-24">
                        <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-5 py-4 font-medium text-navy hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                          <span lang={w.lang}>{w.question}</span>
                          <ChevronDown className="mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                        </summary>
                        <div className="space-y-2 px-5 pb-5">
                          {w.shownInEnglish ? <p className="text-xs font-medium text-muted-foreground">{t("public.shownInEnglish")}</p> : null}
                          <p lang={w.lang} className="whitespace-pre-line text-foreground">
                            {w.answer}
                          </p>
                        </div>
                      </details>
                    );
                  })}
                </div>
              </section>
            ))
          ) : (
            <EmptyState
              icon={<CircleHelp />}
              titleAs="h2"
              title={t("public.emptyTitle")}
              description={t("public.emptyBody")}
              primaryAction={{ label: t("public.allFaqs"), href: "/faqs" }}
              secondaryAction={{ label: t("public.contact"), href: "/contact", variant: "outline" }}
            />
          )}

          {askOn ? (
            <div className="flex flex-col gap-4 rounded-xl border border-border/80 bg-white p-6 sm:flex-row sm:items-center sm:justify-between" data-testid="ask-own-question">
              <div className="flex items-start gap-3">
                <MessageCircleQuestionMark className="mt-0.5 size-5 shrink-0 text-teal-strong" aria-hidden="true" />
                <div>
                  <h2 className="font-semibold text-navy">{t("ask.title")}</h2>
                  <p className="text-sm text-muted-foreground">{t("ask.body")}</p>
                </div>
              </div>
              <Link href={WORKER_QUESTIONS_PATH} className={`text-sm ${LINK}`}>
                {t("ask.button")}
              </Link>
            </div>
          ) : null}

          <p className="flex items-start gap-2 text-sm font-medium text-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
            {t("public.noFees")}
          </p>
        </div>
      </section>
    </div>
  );
}
