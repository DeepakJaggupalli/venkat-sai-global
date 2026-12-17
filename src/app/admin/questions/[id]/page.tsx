import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { WORKER_ANSWER_MAX, WORKER_PUBLIC_ANSWER_MAX, WORKER_PUBLIC_QUESTION_MAX, WORKER_QUESTION_TRANSLATION_LOCALES } from "@/db/schema/worker-questions";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { answerQuestionAction, declineQuestionAction, publishQuestionAction, unpublishQuestionAction } from "@/modules/worker-questions/actions";
import { LOCALE_NAMES, STATUS_LABELS, STATUS_TONE, TOPIC_LABELS, WORKER_QUESTIONS_ADMIN_PATH, WORKER_QUESTIONS_PUBLIC_PATH } from "@/modules/worker-questions/constants";
import { getQuestionDetail, type QuestionDetail } from "@/modules/worker-questions/queries";

export const metadata: Metadata = { title: "Worker question" };

function publishFields(q: QuestionDetail): AdminFieldSpec[] {
  const translated = WORKER_QUESTION_TRANSLATION_LOCALES.flatMap((locale): AdminFieldSpec[] => [
    {
      name: `${locale}Question`,
      label: `Question in ${LOCALE_NAMES[locale]}`,
      kind: "textarea",
      rows: 2,
      optional: true,
      defaultValue: q.translations[locale]?.question ?? null,
      hint: `Up to ${WORKER_PUBLIC_QUESTION_MAX} characters. Fill both ${LOCALE_NAMES[locale]} boxes or leave both empty (the page then shows English).`,
    },
    { name: `${locale}Answer`, label: `Answer in ${LOCALE_NAMES[locale]}`, kind: "textarea", rows: 5, optional: true, defaultValue: q.translations[locale]?.answer ?? null, hint: `Up to ${WORKER_PUBLIC_ANSWER_MAX} characters.` },
  ]);
  return [
    { name: "publicQuestion", label: "Question in English", kind: "textarea", rows: 2, required: true, defaultValue: q.publicQuestion, hint: `Up to ${WORKER_PUBLIC_QUESTION_MAX} characters. A general question anyone could ask.` },
    { name: "publicAnswer", label: "Answer in English", kind: "textarea", rows: 6, required: true, defaultValue: q.publicAnswer, hint: `Up to ${WORKER_PUBLIC_ANSWER_MAX} characters. Rewrite it in general words. No promises of jobs, visas or salaries; link official sources for legal rules.` },
    ...translated,
    { name: "detailsRemoved", label: "I removed names, numbers and personal details", kind: "checkbox", hint: "No names, phone, passport or bank numbers, employers, dates or places that could identify the worker." },
  ];
}

/**
 * One worker question: the worker's own words (reading them is logged), the private answer or decline
 * (support.manage), and the staff-written public copy for /faqs/workers (content.publish).
 */
export default async function WorkerQuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff("support.view");
  await requireFeature("ops.worker_questions");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const q = await getQuestionDetail(ctx, id);
  if (!q) notFound();
  const topic = TOPIC_LABELS[q.topic];
  const canAnswer = staffCan(ctx, "support.manage");
  const canPublish = staffCan(ctx, "content.publish");
  const websiteOn = await featureOn("site.worker_questions");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Worker question"
        title={topic}
        status={
          <span className="flex flex-wrap gap-2">
            <StatusBadge tone={STATUS_TONE[q.status]}>{STATUS_LABELS[q.status]}</StatusBadge>
            {q.publishedAt ? <StatusBadge tone="brand">On the website</StatusBadge> : null}
          </span>
        }
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Worker questions", href: WORKER_QUESTIONS_ADMIN_PATH }, { label: topic }]}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="The worker's question" description="Private: only the worker and staff with Support access see it. Never copy it to the website as it is.">
            {q.question ? (
              <p className="whitespace-pre-line text-foreground" data-testid="worker-question-text">
                {q.question}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">The worker&rsquo;s words are no longer kept (removed by the worker, erased on request, or cleared after the keep period).</p>
            )}
          </SectionCard>

          <SectionCard title="Answer to the worker" description="Plain text in any language. The worker sees it in the People Portal and gets a notification the first time.">
            {canAnswer ? (
              <div className="space-y-4">
                <ActionForm
                  action={answerQuestionAction}
                  hidden={{ id: q.id }}
                  fields={[{ name: "answer", label: "Answer", kind: "textarea", rows: 6, required: true, defaultValue: q.answer, hint: `Up to ${WORKER_ANSWER_MAX} characters. Never ask the worker to pay; for a personal problem, point them to Support.` }]}
                  submitLabel={q.status === "answered" ? "Update answer" : "Send answer"}
                  pendingLabel="Sending…"
                />
                {q.status === "new" ? (
                  <ActionButton
                    action={declineQuestionAction.bind(null, { id: q.id })}
                    confirm={{ title: "Decline this question?", description: "The worker sees that it cannot be answered here and is asked to contact Support. You can still answer it later.", confirmLabel: "Decline" }}
                  >
                    Decline
                  </ActionButton>
                ) : null}
              </div>
            ) : q.answer ? (
              <p className="whitespace-pre-line text-foreground">{q.answer}</p>
            ) : (
              <p className="text-sm text-muted-foreground">Not answered yet. Answering needs the Support (manage) permission.</p>
            )}
          </SectionCard>

          <SectionCard title="On the website" description={`A short copy for ${WORKER_QUESTIONS_PUBLIC_PATH}, rewritten by staff. English is required; Hindi and Telugu are optional and shown as typed by our staff.`}>
            <div className="space-y-4">
              {!websiteOn ? (
                <Callout tone="info" title="The public page is switched off">
                  Published copies are kept and appear when Questions from workers on the website is switched on in Settings, Modules.
                </Callout>
              ) : null}
              {q.status !== "answered" ? (
                <p className="text-sm text-muted-foreground">Answer the worker first. Only answered questions can go on the website.</p>
              ) : canPublish ? (
                <>
                  <ActionForm action={publishQuestionAction} hidden={{ id: q.id }} fields={publishFields(q)} submitLabel={q.publishedAt ? "Save changes" : "Publish on the website"} pendingLabel="Publishing…" />
                  {q.publishedAt ? (
                    <ActionButton
                      action={unpublishQuestionAction.bind(null, { id: q.id })}
                      confirm={{ title: "Take this off the website?", description: "The copy is kept, so you can publish it again later.", confirmLabel: "Take down" }}
                    >
                      Take down
                    </ActionButton>
                  ) : null}
                </>
              ) : q.publicQuestion ? (
                <div className="space-y-2">
                  <p className="font-medium text-foreground">{q.publicQuestion}</p>
                  <p className="whitespace-pre-line text-foreground">{q.publicAnswer}</p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Publishing needs the Content (publish) permission.</p>
              )}
            </div>
          </SectionCard>
        </div>

        <aside className="space-y-6" aria-label="About this question">
          <SectionCard title="Details" headingLevel="h2">
            <KeyValueList
              dense
              columns={1}
              items={[
                { label: "Topic", value: topic },
                { label: "Asked", value: <DateText value={q.createdAt} mode="datetime" /> },
                { label: "Language of the portal", value: LOCALE_NAMES[q.askedLocale] },
                ...(staffCan(ctx, "candidates.view") ? [{ label: "Asked by", value: q.askerName ?? "Account removed" }] : []),
                { label: "Answered", value: q.answeredAt ? <DateText value={q.answeredAt} mode="datetime" /> : "Not yet" },
                ...(q.answeredByName ? [{ label: "Answered by", value: q.answeredByName }] : []),
                { label: "On the website", value: q.publishedAt ? <DateText value={q.publishedAt} mode="datetime" /> : "No" },
                ...(q.publishedByName && q.publishedAt ? [{ label: "Published by", value: q.publishedByName }] : []),
              ]}
            />
          </SectionCard>
          {q.publishedAt && websiteOn ? (
            <Link href={`${WORKER_QUESTIONS_PUBLIC_PATH}#q-${q.id}`} className="block text-sm font-medium text-teal-strong underline underline-offset-4">
              See it on the website
            </Link>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
