import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";

import { FigureStrip } from "@/components/employer/look/figure-strip";
import { RequirementStatusBadge } from "@/components/employer/requirement-status-badge";
import { Flag } from "@/components/public/flag";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { env } from "@/lib/env";
import { parsePage, sp as readParam, type SearchParams } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { employerKindOf } from "@/modules/organizations/employer-kind";
import { REQUIREMENT_KIND_LABELS, REQUIREMENT_STATUS_VALUES, REQUIREMENT_URGENCY_LABELS } from "@/modules/operations/constants";
import { listOrgRequirements } from "@/modules/operations/queries";
import { featureOn } from "@/modules/settings/feature-gate";
import type { EmployerRequirementListItem } from "@/modules/operations/types";

import { getRequirementSummary } from "../_lib/dashboard-queries";

export const metadata: Metadata = { title: "Workforce requirements" };

type StatusFilter = (typeof REQUIREMENT_STATUS_VALUES)[number] | "open" | undefined;

export default async function EmployerRequirementsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireOrgMember("employer", "employer.requirements.manage");
  const sp = await searchParams;
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const raw = readParam(sp, "status") ?? "open";
  const status: StatusFilter = raw === "all" ? undefined : raw === "open" ? "open" : (REQUIREMENT_STATUS_VALUES as readonly string[]).includes(raw) ? (raw as StatusFilter) : "open";
  const page = parsePage(sp, { defaultSize: 20, maxSize: 50 });
  // The figures at the top are part of the Employer Portal new look (switch employer.new_look).
  const newLook = await featureOn("employer.new_look");
  const [result, summary] = await Promise.all([listOrgRequirements(ctx, { status }, page), newLook ? getRequirementSummary(ctx).catch(() => null) : Promise.resolve(null)]);
  // The Travel Agency Portal calls these manpower requests, made for its clients (its menu says so too).
  const agency = employerKindOf(ctx.organization) === "travel_agency";
  const activeHref = raw === "all" ? "/employer/requirements?status=all" : status === "open" ? "/employer/requirements" : `/employer/requirements?status=${status}`;

  return (
    <div className={newLook ? "space-y-8" : "space-y-6"}>
      <PageHeader
        title={agency ? "Manpower requirements" : "Workforce requirements"}
        description={
          agency
            ? "Tell Venkat Sai how many workers your clients need, for which trades and by when. Our team sources, screens and tests the workers."
            : "Tell Venkat Sai how many people you need, for which trades and by when. Our team sources, screens and tests candidates for you."
        }
        actions={[{ label: agency ? "Request manpower" : "New requirement", href: "/employer/requirements/new" }]}
      />
      {summary ? (
        <FigureStrip
          label={agency ? "Manpower requests at a glance" : "Requirements at a glance"}
          items={[
            { key: "open", label: "Open", value: summary.open, hint: "Submitted and in progress" },
            { key: "workers", label: "Workers on open requests", value: summary.openPositions },
            { key: "drafts", label: "Drafts", value: summary.drafts, hint: summary.drafts > 0 ? "Not sent to Venkat Sai yet" : undefined, href: "/employer/requirements?status=draft", attention: summary.drafts > 0 },
            { key: "total", label: "All time", value: summary.total, href: "/employer/requirements?status=all" },
          ]}
        />
      ) : null}
      <LinkTabs
        label="Requirement status"
        activeHref={activeHref}
        items={[
          { href: "/employer/requirements", label: "Open" },
          { href: "/employer/requirements?status=draft", label: "Drafts" },
          { href: "/employer/requirements?status=filled", label: "Filled" },
          { href: "/employer/requirements?status=cancelled", label: "Cancelled" },
          { href: "/employer/requirements?status=all", label: "All" },
        ]}
      />
      <DataTable<EmployerRequirementListItem>
        caption="Workforce requirements"
        rows={result.items}
        getRowId={(r) => r.id}
        rowLink={(r) => ({ href: `/employer/requirements/${r.id}`, label: `Open ${r.title}` })}
        columns={[
          {
            id: "title",
            header: "Requirement",
            primary: true,
            cell: (r) => (
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{r.title}</p>
                <p className="text-xs text-muted-foreground">
                  {r.code} · {REQUIREMENT_KIND_LABELS[r.kind]}
                </p>
              </div>
            ),
          },
          { id: "status", header: "Status", cell: (r) => <RequirementStatusBadge status={r.status} /> },
          // The country column and the "Workers" wording are part of the new look (off = the previous columns).
          ...(newLook
            ? [
                {
                  id: "country",
                  header: "Country",
                  hideOnMobile: true,
                  cell: (r: EmployerRequirementListItem) =>
                    r.countryCode ? (
                      <span className="inline-flex items-center gap-2">
                        <Flag code={r.countryCode} />
                        {r.countryCode}
                      </span>
                    ) : (
                      "—"
                    ),
                },
                { id: "positions", header: "Workers", align: "right" as const, cell: (r: EmployerRequirementListItem) => <span className="tabular-nums">{r.totalPositions}</span> },
              ]
            : [{ id: "positions", header: "Positions", align: "right" as const, cell: (r: EmployerRequirementListItem) => r.totalPositions }]),
          { id: "urgency", header: "Urgency", hideOnMobile: true, cell: (r) => REQUIREMENT_URGENCY_LABELS[r.urgency] },
          { id: "joining", header: "Joining by", hideOnMobile: true, nowrap: true, cell: (r) => (r.joiningBy ? <DateText value={r.joiningBy} dateOnly /> : "—") },
          { id: "submitted", header: "Submitted", hideOnMobile: true, nowrap: true, cell: (r) => (r.submittedAt ? <DateText value={r.submittedAt} timeZone={timeZone} /> : "Not yet") },
        ]}
        empty={
          <EmptyState
            icon={<ClipboardList aria-hidden="true" />}
            title={status === "open" ? "No open requirements" : "Nothing here"}
            description={status === "open" ? "Send your first requirement: list the trades, positions and joining date, and Venkat Sai will get back to you." : "Requirements with this status appear here."}
            primaryAction={{ label: "New requirement", href: "/employer/requirements/new" }}
          />
        }
        footer={
          result.pageCount > 1 ? (
            <Pagination pathname="/employer/requirements" searchParams={sp} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="requirements" />
          ) : undefined
        }
      />
    </div>
  );
}
