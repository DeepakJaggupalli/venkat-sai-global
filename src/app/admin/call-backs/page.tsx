import { PhoneCall } from "lucide-react";
import type { Metadata } from "next";

import { CallbacksList } from "@/components/admin/callbacks/callbacks-list";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterChips, FilterPendingRegion, FilterScope, FilterSelect, SearchInput } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { CALLBACK_LANGUAGES, CALLBACK_TOPICS } from "@/db/schema/callback-requests";
import { parsePage, type SearchParams } from "@/lib/http";
import { countCallbackTabs, listCallbacks } from "@/modules/callbacks/queries";
import { CALLBACK_ADMIN_PATH, CALLBACK_LANGUAGE_LABELS, CALLBACK_PERMISSION, CALLBACK_TAB_LABELS, CALLBACK_TABS, CALLBACK_TOPIC_LABELS, type CallbackTab } from "@/modules/callbacks/rules";
import { parseCallbackSearch, type CallbackListSearch } from "@/modules/callbacks/schemas";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Call-backs" };

const EMPTY: Record<CallbackTab, { title: string; description: string }> = {
  new: { title: "No new requests", description: "Requests from the Request a call back form wait here until their time window starts." },
  due: { title: "Nobody to call right now", description: "Requests move here when the time the person chose has started." },
  overdue: { title: "Nothing overdue", description: "Requests whose time window ended without a logged call appear here. Call them first." },
  later: { title: "No calls planned for later", description: "After No answer or a planned follow-up, the request waits here for its next window." },
  done: { title: "Nothing closed yet", description: "Closed requests stay here for the days set in Settings, Recruitment, then they are deleted." },
};

const TOPIC_OPTIONS = CALLBACK_TOPICS.map((value) => ({ value, label: CALLBACK_TOPIC_LABELS[value] }));
const LANGUAGE_OPTIONS = CALLBACK_LANGUAGES.map((value) => ({ value, label: CALLBACK_LANGUAGE_LABELS[value] }));
const MINE_OPTIONS = [{ value: "1", label: "Assigned to me" }];

function tabHref(tab: CallbackTab, search: CallbackListSearch): string {
  const params = new URLSearchParams({ tab });
  if (search.topic) params.set("topic", search.topic);
  if (search.language) params.set("language", search.language);
  if (search.mine) params.set("mine", "1");
  if (search.q) params.set("q", search.q);
  return `${CALLBACK_ADMIN_PATH}?${params.toString()}`;
}

/**
 * Call-backs: people who asked us to phone them from the website. Due now first, then overdue; open a request to
 * see the number (logged), log the call and make a task or a CV with one click.
 */
export default async function CallBacksPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("site.callbacks");
  const ctx = await requireStaff(CALLBACK_PERMISSION);
  const raw = await searchParams;
  const search = parseCallbackSearch(raw);
  const now = new Date();
  const counts = await countCallbackTabs(ctx, search, now);
  const tab: CallbackTab = search.tab ?? (counts.due > 0 ? "due" : counts.overdue > 0 ? "overdue" : "new");
  const result = await listCallbacks(ctx, { ...search, tab }, parsePage(raw, { defaultSize: 25 }), now);
  const filtered = Boolean(search.topic || search.language || search.mine || search.q);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Call-backs"
        description="People who asked us to phone them from the website, with the time and language they chose (India time, Monday to Saturday). Open a request to see the number (the view is logged), call, and log what happened. No answer moves it to the next window; after three calls without an answer it closes."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Call-backs" }]}
      />
      <LinkTabs label="Call-back views" activeHref={tabHref(tab, search)} items={CALLBACK_TABS.map((t) => ({ href: tabHref(t, search), label: CALLBACK_TAB_LABELS[t], count: counts[t] }))} />
      <FilterScope>
        <div className="space-y-4">
          <FilterBar
            label="Filter call-backs"
            paramKeys={["q", "topic", "language", "mine"]}
            search={<SearchInput label="Search call-backs" placeholder="Reference or name" maxLength={60} />}
          >
            <FilterSelect param="topic" label="Topic" allLabel="All topics" options={TOPIC_OPTIONS} />
            <FilterSelect param="language" label="Language" allLabel="All languages" options={LANGUAGE_OPTIONS} />
            <FilterSelect param="mine" label="Assigned" allLabel="Everyone" options={MINE_OPTIONS} />
          </FilterBar>
          <FilterChips
            filters={[
              { param: "topic", label: "Topic", options: TOPIC_OPTIONS },
              { param: "language", label: "Language", options: LANGUAGE_OPTIONS },
              { param: "mine", label: "Assigned", options: MINE_OPTIONS },
              { param: "q", label: "Search" },
            ]}
          />
          <FilterPendingRegion>
            {result.items.length ? (
              <div className="space-y-4">
                <CallbacksList items={result.items} now={now} />
                <Pagination pathname={CALLBACK_ADMIN_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="requests" />
              </div>
            ) : (
              <EmptyState
                icon={<PhoneCall />}
                title={filtered ? "No requests match" : EMPTY[tab].title}
                description={filtered ? "Try another topic, language or name, or clear the filters." : EMPTY[tab].description}
              />
            )}
          </FilterPendingRegion>
        </div>
      </FilterScope>
    </div>
  );
}
