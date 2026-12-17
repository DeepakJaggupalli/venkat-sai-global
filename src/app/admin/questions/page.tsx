import { MessageCircleQuestionMark } from "lucide-react";
import type { Metadata } from "next";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { WORKER_QUESTION_TOPICS } from "@/db/schema/worker-questions";
import { parsePage, sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import {
  LOCALE_NAMES,
  QUEUE_TAB_LABELS,
  QUEUE_TABS,
  STATUS_LABELS,
  STATUS_TONE,
  TOPIC_LABELS,
  WORKER_QUESTIONS_ADMIN_PATH,
  workerQuestionAdminHref,
  type QueueTab,
} from "@/modules/worker-questions/constants";
import { countQueue, listQueue } from "@/modules/worker-questions/queries";
import { queueTabParamSchema, topicParamSchema } from "@/modules/worker-questions/schemas";

export const metadata: Metadata = { title: "Worker questions" };

const PATH = WORKER_QUESTIONS_ADMIN_PATH;

const EMPTY: Record<QueueTab, { title: string; description: string }> = {
  new: { title: "No questions waiting", description: "Questions appear here when a worker asks one in the People Portal." },
  answered: { title: "No answered questions", description: "Answered questions stay here until the worker removes them or the keep period ends." },
  declined: { title: "No declined questions", description: "Questions you decline are pointed to Support in the worker's account." },
  published: { title: "Nothing on the website yet", description: "Open an answered question and publish a short copy without personal details." },
};

/**
 * Worker questions queue (support.view): newest first by tab and topic. The list never shows the worker's name or
 * words; open a question to read and answer it.
 */
export default async function WorkerQuestionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaff("support.view");
  await requireFeature("ops.worker_questions");
  const params = await searchParams;
  const tabParsed = queueTabParamSchema.safeParse(sp(params, "tab"));
  const tab: QueueTab = tabParsed.success ? tabParsed.data : "new";
  const topicParsed = topicParamSchema.safeParse(sp(params, "topic"));
  const topic = topicParsed.success ? topicParsed.data : undefined;
  const page = parsePage(params, { defaultSize: 25 });
  const [counts, result] = await Promise.all([countQueue(), listQueue({ tab, topic }, page)]);
  const tabHref = (t: QueueTab) => `${PATH}?tab=${t}${topic ? `&topic=${topic}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worker questions"
        description="General questions workers ask in the People Portal. Answer privately, or decline and point them to Support. Answered questions can go on the website as a short copy you rewrite without names, numbers or personal details."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Worker questions" }]}
      />
      <LinkTabs label="Question status" activeHref={tabHref(tab)} items={QUEUE_TABS.map((t) => ({ href: tabHref(t), label: QUEUE_TAB_LABELS[t], count: counts[t] }))} />
      <FilterScope>
        <FilterBar paramKeys={["topic"]}>
          <FilterSelect param="topic" label="Topic" allLabel="All topics" options={WORKER_QUESTION_TOPICS.map((value) => ({ value, label: TOPIC_LABELS[value] }))} />
        </FilterBar>
        <FilterPendingRegion>
          <DataTable
            caption="Worker questions"
            rows={result.items}
            getRowId={(r) => r.id}
            rowLink={(r) => ({ href: workerQuestionAdminHref(r.id), label: `Open question: ${TOPIC_LABELS[r.topic]}` })}
            columns={[
              { id: "topic", header: "Topic", primary: true, cell: (r) => <span className="font-medium">{TOPIC_LABELS[r.topic]}</span> },
              { id: "asked", header: "Asked", nowrap: true, cell: (r) => <DateText value={r.createdAt} mode="datetime" /> },
              { id: "language", header: "Language", hideOnMobile: true, cell: (r) => LOCALE_NAMES[r.askedLocale] },
              {
                id: "status",
                header: "Status",
                cell: (r) => (
                  <StatusBadge size="sm" tone={STATUS_TONE[r.status]}>
                    {STATUS_LABELS[r.status]}
                  </StatusBadge>
                ),
              },
              {
                id: "published",
                header: "On the website",
                hideOnMobile: true,
                cell: (r) =>
                  r.publishedAt ? (
                    <span className="text-sm">
                      Since <DateText value={r.publishedAt} />
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">No</span>
                  ),
              },
            ]}
            empty={
              topic ? (
                <EmptyState title={`No questions about ${TOPIC_LABELS[topic].toLowerCase()} here`} primaryAction={{ label: "All topics", href: `${PATH}?tab=${tab}`, variant: "outline" }} />
              ) : (
                <EmptyState icon={<MessageCircleQuestionMark />} title={EMPTY[tab].title} description={EMPTY[tab].description} />
              )
            }
            footer={result.pageCount > 1 ? <Pagination pathname={PATH} searchParams={params} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="questions" /> : undefined}
          />
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}
