import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { PracticeNextSteps, PracticeOnlyNote } from "@/components/public/practice-tests/blocks";
import { PracticeQuiz } from "@/components/public/practice-tests/practice-quiz";
import { LinkChips } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata } from "@/components/public/server";
import { absoluteUrl } from "@/lib/env";
import { PRACTICE_TESTS, PRACTICE_TESTS_PATH, practiceTestBySlug, practiceTestPath } from "@/modules/practice-tests/content";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { requireFeature } from "@/modules/settings/feature-gate";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams(): { slug: string }[] {
  return PRACTICE_TESTS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const test = practiceTestBySlug(slug);
  if (!test) return { title: "Practice tests" };
  return buildPageMetadata({ title: test.metaTitle, description: test.metaDescription, path: practiceTestPath(test.slug) });
}

/** One free practice test: the questions, marked in the browser, then the score, the explanations and next steps. */
export default async function PracticeTestPage({ params }: Props) {
  await requireFeature("site.practice_tests");
  const { slug } = await params;
  const test = practiceTestBySlug(slug);
  if (!test) notFound();
  const url = absoluteUrl(practiceTestPath(test.slug));

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Practice tests", url: absoluteUrl(PRACTICE_TESTS_PATH) },
            { name: test.name, url },
          ]),
          webPageJsonLd({ name: test.title, description: test.metaDescription, url }),
        ]}
      />
      <PageHero
        eyebrow="Free practice test"
        title={test.title}
        intro={<p>{test.summary}</p>}
        meta={
          <>
            <span>{test.questions.length} questions</span>
            <span>Suits: {test.suits}</span>
            <span>Free, no sign-up</span>
          </>
        }
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Practice tests", href: PRACTICE_TESTS_PATH }, { label: test.name }]}
      />
      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 max-w-3xl space-y-6">
            <PracticeOnlyNote />
            <PracticeQuiz slug={test.slug} title={test.title} questions={test.questions} shareUrl={url} nextSteps={<PracticeNextSteps />} />
          </div>
          <div>
            <LinkChips title="Other practice tests" links={PRACTICE_TESTS.filter((t) => t.slug !== test.slug).map((t) => ({ href: practiceTestPath(t.slug), label: t.name }))} testId="practice-other-tests" />
          </div>
        </div>
      </section>
    </>
  );
}
