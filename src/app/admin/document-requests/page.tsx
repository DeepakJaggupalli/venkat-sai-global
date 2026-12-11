import { FileCheck2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { staffTimeZone } from "@/app/admin/pipeline/_shared/server";
import { DocumentRequestsList } from "@/components/admin/document-requests/requests-list";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, SearchInput } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import type { SearchParams } from "@/lib/http";
import { countRequestsForStaff, listRequestsForStaff } from "@/modules/document-requests/queries";
import { ADMIN_PATH, LIST_TAB_LABELS, LIST_TABS, type ListTab } from "@/modules/document-requests/rules";
import { parseListSearch } from "@/modules/document-requests/schemas";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Document requests" };

const EMPTY: Record<ListTab, { title: string; description: string }> = {
  review: { title: "Nothing to review", description: "When a person uploads a document you asked for, it waits here until someone accepts it, asks again or marks it as not needed." },
  to_send: { title: "Every link was sent", description: "New requests wait here until their link is sent on WhatsApp from this list or the request page." },
  reminder_due: {
    title: "No reminders due",
    description: "Requests appear here when nothing was uploaded for the reminder period (Settings, Recruitment). People with an account are reminded automatically.",
  },
  open: { title: "No open requests", description: "Ask for documents from a CV page, a candidate page, or a requirement's shortlists." },
  closed: { title: "Nothing closed yet", description: "Completed, expired and stopped requests stay here for the keep period (Settings, Recruitment), then they are deleted." },
};

function tabHref(tab: ListTab, q: string | null, requirementId: string | null): string {
  const params = new URLSearchParams({ show: tab });
  if (q) params.set("q", q);
  if (requirementId) params.set("requirement", requirementId);
  return `${ADMIN_PATH}?${params.toString()}`;
}

/**
 * Document requests: uploads to review, links not sent yet, reminders due (people without an account), open and
 * closed requests. ?requirement= narrows every tab to one requirement (the send queue of a bulk request).
 */
export default async function DocumentRequestsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.document_requests");
  const ctx = await requireStaff(["candidates.view", "candidates.manage"]);
  const raw = await searchParams;
  const search = parseListSearch(raw);
  const show: ListTab = search.show ?? "review";
  const [counts, result] = await Promise.all([countRequestsForStaff(ctx, search), listRequestsForStaff(ctx, { ...search, show })]);
  const canContact = staffCan(ctx, "candidates.view_contact");
  const tz = staffTimeZone(ctx);
  const requirementCode = result.items.find((i) => i.requirement)?.requirement?.code ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document requests"
        description="Documents we asked people for with a private link. Review what they sent, send links and reminders on WhatsApp (the number is logged), and close what is done."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Document requests" }]}
      />
      {search.requirementId ? (
        <p className="text-sm text-foreground" data-testid="drq-requirement-filter">
          Showing requests for requirement {requirementCode ?? "selected"}.{" "}
          <Link href={tabHref(show, search.q, null)} className="font-medium text-teal-strong underline underline-offset-4">
            Show all requirements
          </Link>
        </p>
      ) : null}
      <LinkTabs
        label="Document request views"
        activeHref={tabHref(show, search.q, search.requirementId)}
        items={LIST_TABS.map((tab) => ({ href: tabHref(tab, search.q, search.requirementId), label: LIST_TAB_LABELS[tab], count: counts[tab] }))}
      />
      <FilterScope>
        <div className="space-y-4">
          <FilterBar label="Search document requests" paramKeys={["q"]} search={<SearchInput label="Search document requests" placeholder="Request or CV reference, or name" maxLength={60} />} />
          <FilterPendingRegion>
            {result.items.length ? (
              <div className="space-y-4">
                <DocumentRequestsList items={result.items} timeZone={tz} showWhatsapp={canContact && (show === "to_send" || show === "reminder_due")} />
                <Pagination pathname={ADMIN_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="requests" />
              </div>
            ) : (
              <EmptyState
                icon={<FileCheck2 />}
                title={search.q ? "No requests match" : EMPTY[show].title}
                description={search.q ? "Try another reference or name." : EMPTY[show].description}
              />
            )}
          </FilterPendingRegion>
        </div>
      </FilterScope>
    </div>
  );
}
