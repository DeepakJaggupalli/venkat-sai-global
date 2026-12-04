import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { PracticeNextSteps, PracticeOnlyNote } from "@/components/public/practice-tests/blocks";
import { buildPageMetadata } from "@/components/public/server";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { PRACTICE_TESTS, PRACTICE_TESTS_PATH, practiceTestPath } from "@/modules/practice-tests/content";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

const HEADING = "Practise for your trade test";
const DESCRIPTION = "Free practice questions for welders, pipe fitters, electricians, plumbers, HVAC technicians, riggers and scaffolders, plus site safety. Answers explained.";

export const metadata: Metadata = buildPageMetadata({ title: "Free practice tests for trade workers", description: DESCRIPTION, path: PRACTICE_TESTS_PATH });

/** /practice-tests: every free practice test as a card (questions, who it suits), then the next steps. */
export default async function PracticeTestsPage() {
  await requireFeature("site.practice_tests");
  const [canBook, canSendCv] = await Promise.all([featureOn("site.bookings"), featureOn("site.quick_apply")]);
  const url = absoluteUrl(PRACTICE_TESTS_PATH);

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Practice tests", url },
          ]),
          webPageJsonLd({ name: HEADING, description: DESCRIPTION, url }),
        ]}
      />
      <PageHero
        eyebrow="Free practice tests"
        title={HEADING}
        intro={
          <>
            <p>Multiple-choice questions on site safety and the basics of your trade, with the right answer explained for every question.</p>
            <p className="mt-3">Free and with no sign-up. Your answers are marked on your own phone or computer and are not stored.</p>
          </>
        }
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Practice tests" }]}
        photo={stockPhoto("classroom")}
      />

      <section aria-labelledby="choose-test" className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-6">
          <h2 id="choose-test" className="font-heading text-2xl font-semibold text-navy">
            Choose a test
          </h2>
          <PracticeOnlyNote />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="practice-test-list">
            {PRACTICE_TESTS.map((t) => (
              <li
                key={t.slug}
                className="relative flex flex-col rounded-3xl border border-border bg-white p-6 transition-colors hover:border-teal/50 hover:bg-teal-soft/40 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
              >
                <h3 className="font-heading text-lg font-semibold text-navy">
                  {/* The link covers the whole card; its name stays the test title. */}
                  <Link href={practiceTestPath(t.slug)} className="after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none">
                    {t.title}
                  </Link>
                </h3>
                <p className="mt-2 text-sm text-muted-foreground">{t.summary}</p>
                <dl className="mt-4 space-y-1 text-sm">
                  <div className="flex gap-1.5">
                    <dt className="font-medium text-foreground">Questions:</dt>
                    <dd className="text-muted-foreground">{t.questions.length}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt className="font-medium text-foreground">Suits:</dt>
                    <dd className="text-muted-foreground">{t.suits}</dd>
                  </div>
                </dl>
                <p aria-hidden="true" className="mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold text-teal-strong">
                  Start the test
                  <ArrowRight className="size-4" />
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {canBook || canSendCv ? (
        <section aria-labelledby="practice-next" className="py-12 sm:py-16">
          <div className="container-page">
            <h2 id="practice-next" className="font-heading text-2xl font-semibold text-navy">
              Ready for the next step?
            </h2>
            <div className="mt-5 flex flex-wrap gap-3">
              <PracticeNextSteps />
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
