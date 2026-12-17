import type { Metadata } from "next";
import { FolderKanban } from "lucide-react";

import { labelFor, TALENT_LIST_KIND_LABELS } from "@/components/employer-talent/labels";
import { ListFormDialog } from "@/components/employer-talent/list-form-dialog";
import { FigureStrip } from "@/components/employer/look/figure-strip";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SearchParams } from "@/lib/http";
import { orgCan, requireOrgMember } from "@/modules/identity/authz";
import { asEmployer } from "@/modules/recruitment/actors";
import { listTalentLists } from "@/modules/recruitment/queries";
import type { TalentListSummary } from "@/modules/recruitment/types";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { orgJobOptions } from "./_lib/queries";

export const metadata: Metadata = { title: "Talent lists" };

export default async function TalentListsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireOrgMember("employer", "employer.candidates.lists");
  await requireFeature("employer.talent_lists");
  const sp = await searchParams;
  const showArchived = sp.archived === "1";
  // newLook: the figures at the top (Employer Portal new look, switch employer.new_look).
  const [all, jobs, newLook, searchOn] = await Promise.all([listTalentLists(asEmployer(ctx), { includeArchived: true }), orgJobOptions(ctx), featureOn("employer.new_look"), featureOn("employer.candidate_search")]);
  const rows = all.filter((l) => (showArchived ? l.archivedAt !== null : l.archivedAt === null));
  const archivedCount = all.filter((l) => l.archivedAt !== null).length;
  const canSearch = orgCan(ctx, "employer.candidates.search") && searchOn;
  const active = all.filter((l) => l.archivedAt === null);

  return (
    <div className={newLook ? "space-y-8" : "space-y-6"}>
      <PageHeader
        title="Talent lists"
        description="Shortlists, saved candidates and hiring projects. Notes on lists stay inside your organisation."
        actions={<ListFormDialog jobs={jobs} />}
      />
      {all.length && newLook ? (
        <FigureStrip
          label="Talent lists at a glance"
          items={[
            { key: "active", label: "Active lists", value: active.length },
            { key: "shared", label: "Shared with your team", value: active.filter((l) => l.isShared).length },
            { key: "mine", label: "Created by you", value: active.filter((l) => l.isOwn).length },
            { key: "archived", label: "Archived", value: archivedCount, href: archivedCount ? "/employer/lists?archived=1" : null },
          ]}
        />
      ) : null}
      <LinkTabs
        label="List status"
        items={[
          { href: "/employer/lists", label: "Active", count: all.length - archivedCount, match: "exact" },
          { href: "/employer/lists?archived=1", label: "Archived", count: archivedCount },
        ]}
      />
      <DataTable<TalentListSummary>
        caption={showArchived ? "Archived talent lists" : "Active talent lists"}
        rows={rows}
        getRowId={(l) => l.id}
        rowLink={(l) => ({ href: `/employer/lists/${l.id}`, label: `Open ${l.name}` })}
        columns={[
          {
            id: "name",
            header: "List",
            primary: true,
            cell: (l) => (
              <div className="min-w-0">
                <p className="font-medium">{l.name}</p>
                {l.description ? <p className="line-clamp-1 text-xs text-muted-foreground">{l.description}</p> : null}
              </div>
            ),
          },
          { id: "kind", header: "Type", cell: (l) => labelFor(TALENT_LIST_KIND_LABELS, l.kind) },
          { id: "items", header: "Candidates", align: "right", cell: (l) => (newLook ? <span className="tabular-nums">{l.itemCount}</span> : l.itemCount) },
          {
            id: "sharing",
            header: "Sharing",
            cell: (l) => (
              <StatusBadge tone={l.isShared ? "info" : "neutral"} size="sm">
                {l.isShared ? "Team" : "Private"}
              </StatusBadge>
            ),
          },
          { id: "owner", header: "Created by", hideOnMobile: true, cell: (l) => (l.isOwn ? "You" : (l.createdByName ?? "—")) },
          { id: "updated", header: "Updated", hideOnMobile: true, cell: (l) => <DateText value={l.updatedAt} /> },
        ]}
        empty={
          showArchived ? (
            <EmptyState title="No archived lists" description="Lists you archive appear here and can be restored." />
          ) : (
            <EmptyState
              icon={<FolderKanban aria-hidden />}
              title="No talent lists yet"
              description="Create a list for a role or project, then add candidates from search or from your pipeline."
              primaryAction={canSearch ? { label: "Find candidates", href: "/employer/candidates" } : undefined}
            />
          )
        }
      />
    </div>
  );
}
