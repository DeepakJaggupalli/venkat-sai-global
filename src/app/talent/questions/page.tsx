import { CircleCheck, CircleSlash, Clock, Globe } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { intlLocale } from "@/components/jobs/labels";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { AskQuestionForm } from "@/components/worker-questions/ask-form";
import { RemoveQuestionButton } from "@/components/worker-questions/remove-button";
import type { WorkerQuestionStatus } from "@/db/schema/worker-questions";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { getSetting } from "@/modules/settings";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { STATUS_TONE, WORKER_QUESTIONS_PUBLIC_PATH } from "@/modules/worker-questions/constants";
import { askFormLabels, removeLabels } from "@/modules/worker-questions/i18n";
import { listMyQuestions } from "@/modules/worker-questions/queries";
import { clampMaxOpen } from "@/modules/worker-questions/rules";

import { requireOnboardedCandidate } from "../_lib/guard";
import { askQuestionAction, removeQuestionAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("worker-questions");
  return { title: t("page.title") };
}

const STATUS_ICON: Record<WorkerQuestionStatus, ReactNode> = {
  new: <Clock aria-hidden="true" />,
  answered: <CircleCheck aria-hidden="true" />,
  declined: <CircleSlash aria-hidden="true" />,
};

const LINK = "font-medium text-teal-strong underline underline-offset-4";

/**
 * People Portal "Ask a question" (talent.worker_questions): the worker asks a general question, reads the office's
 * private answers and may remove a question. Personal problems are pointed to Urgent help and Support. Only the
 * worker's own rows are read (by user id).
 */
export default async function TalentQuestionsPage() {
  await requireFeature("talent.worker_questions");
  const { user } = await requireOnboardedCandidate();
  const [t, locale, maxOpenSetting, mine, helpOn, websiteOn] = await Promise.all([
    getT("worker-questions"),
    getLocale(),
    getSetting("worker_questions.max_open"),
    listMyQuestions(user.id),
    featureOn("ops.help_requests"),
    featureOn("site.worker_questions"),
  ]);
  const maxOpen = clampMaxOpen(maxOpenSetting);
  // Urgent help is named only while its switch is on.
  const personalNote = helpOn ? t("note.personal") : t("note.personalNoHelp");
  const timeZone = user.timezone ?? env().DEFAULT_TIMEZONE;
  const date = (d: Date) => formatDate(d, { timeZone, locale: intlLocale(locale) });

  return (
    <div className="space-y-6">
      <PageHeader title={t("page.title")} description={t("page.intro")} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <SectionCard title={t("form.title")}>
            <AskQuestionForm action={askQuestionAction} labels={askFormLabels(t, maxOpen)} />
          </SectionCard>

          <SectionCard title={t("mine.title")}>
            {mine.length ? (
              <ul className="divide-y divide-border" data-testid="my-questions">
                {mine.map((q) => {
                  const topic = t(`topic.${q.topic}`);
                  return (
                    <li key={q.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-muted-foreground">
                          <span className="font-medium text-foreground">{topic}</span> · {t("mine.asked", { date: date(q.createdAt) })}
                        </p>
                        <span className="flex flex-wrap items-center gap-2">
                          <StatusBadge size="sm" tone={STATUS_TONE[q.status]} icon={STATUS_ICON[q.status]}>
                            {t(`status.${q.status}`)}
                          </StatusBadge>
                          {q.publishedAt && websiteOn ? (
                            <StatusBadge size="sm" tone="brand" icon={<Globe aria-hidden="true" />}>
                              {t("mine.published")}
                            </StatusBadge>
                          ) : null}
                        </span>
                      </div>
                      <div>
                        <p className="sr-only">{t("mine.yourQuestion")}</p>
                        {q.question ? <p className="whitespace-pre-line text-foreground">{q.question}</p> : <p className="text-sm text-muted-foreground italic">{t("mine.cleared")}</p>}
                      </div>
                      {q.status === "answered" && q.answer ? (
                        <div className="space-y-1 rounded-xl bg-surface-subtle p-3">
                          <p className="text-sm font-semibold text-foreground">
                            {t("mine.answer")}
                            {q.answeredAt ? <span className="font-normal text-muted-foreground"> · {t("mine.answeredOn", { date: date(q.answeredAt) })}</span> : null}
                          </p>
                          <p className="whitespace-pre-line text-foreground">{q.answer}</p>
                        </div>
                      ) : null}
                      {q.status === "declined" ? (
                        <p className="text-sm text-foreground">
                          {t("mine.declined")}{" "}
                          <Link href="/talent/support/new" className={LINK}>
                            {t("mine.openSupport")}
                          </Link>
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-2">
                        {q.publishedAt && websiteOn ? (
                          <Link href={`${WORKER_QUESTIONS_PUBLIC_PATH}?lang=${locale}#q-${q.id}`} className={`text-sm ${LINK}`}>
                            {t("mine.publishedLink")}
                          </Link>
                        ) : null}
                        <div className="ms-auto">
                          <RemoveQuestionButton action={removeQuestionAction.bind(null, { id: q.id })} labels={removeLabels(t, q.publishedAt !== null)} srContext={`${topic}, ${date(q.createdAt)}`} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title={t("mine.empty")} />
            )}
          </SectionCard>
        </div>

        <aside className="space-y-4" aria-label={t("note.title")}>
          <Callout tone="warning" title={t("note.title")}>
            <ul className="list-disc space-y-1 pl-5">
              <li>{t("note.privacy")}</li>
              <li>{personalNote}</li>
              <li>{t("note.limit", { max: maxOpen })}</li>
            </ul>
          </Callout>
          <nav aria-label={personalNote} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {helpOn ? (
              <Link href="/talent/need-help" className={LINK}>
                {t("note.urgentHelp")}
              </Link>
            ) : null}
            <Link href="/talent/support" className={LINK}>
              {t("note.support")}
            </Link>
          </nav>
        </aside>
      </div>
    </div>
  );
}
