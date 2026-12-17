import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterChips, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { FEATURE_AREA_IDS, FEATURE_AREAS, featureShortName } from "@/config/feature-meta";
import { FEATURES, type FeatureKey } from "@/config/features";
import { env } from "@/lib/env";
import { humanize } from "@/lib/format";
import { parsePage, sp as firstParam, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";

import { SETTINGS_CRUMB, SettingsNav } from "../../_components/settings-nav";
import { PORTAL_LABELS } from "../_components/flag-row";
import { historyFilterSchema, listFlagHistory, type FlagHistoryRow } from "../_lib/queries";

export const metadata: Metadata = { title: "Modules change history" };

const PARAMS = ["key", "area"] as const;
const keyOptions = (Object.keys(FEATURES) as FeatureKey[]).map((k) => ({ value: k, label: `${featureShortName(k)} (${k})` })).sort((a, b) => a.label.localeCompare(b.label));
const areaOptions = FEATURE_AREA_IDS.map((a) => ({ value: a, label: FEATURE_AREAS[a].label }));

function isFeatureKey(key: string): key is FeatureKey {
  return key in FEATURES;
}

/** What changed, in plain words, from the audit row's action and metadata. */
function describeChange(row: FlagHistoryRow): { label: string; tone: "success" | "neutral" | "info"; detail: string | null } {
  const m = row.metadata;
  if (row.action === "feature_flag.updated") {
    const on = m.to === true;
    return { label: on ? "Switched on" : "Switched off", tone: on ? "success" : "neutral", detail: typeof m.area === "string" && m.area in FEATURE_AREAS ? `With the whole ${FEATURE_AREAS[m.area as keyof typeof FEATURE_AREAS].label} area` : null };
  }
  if (row.action === "feature_flag.rules_updated") {
    const portals = Array.isArray(m.portals) ? m.portals.map((p) => PORTAL_LABELS[String(p)] ?? String(p)) : [];
    const parts = [portals.length ? `Only in ${portals.join(", ")}` : "", m.staffOnly === true ? "Staff only" : ""].filter(Boolean);
    return { label: "Rules changed", tone: "info", detail: parts.length ? parts.join("; ") : "No rules (applies everywhere)" };
  }
  return { label: humanize(row.action.replace(/^feature_flag\./, "")), tone: "neutral", detail: null };
}

export default async function ModulesHistoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("settings.view");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const params = await searchParams;
  const filter = historyFilterSchema.parse({ key: firstParam(params, "key"), area: firstParam(params, "area") });
  const page = parsePage(params, { defaultSize: 50, maxSize: 100 });
  const result = await listFlagHistory(filter, page);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Modules change history"
        description="Every time a switch was turned on or off or its rules changed: when, who and what. Entries come from the audit log and cannot be edited."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, SETTINGS_CRUMB, { label: "Modules", href: "/admin/settings/modules" }, { label: "Change history" }]}
      />
      <SettingsNav />
      <FilterScope>
        <FilterBar paramKeys={[...PARAMS]} label="Filter change history">
          <FilterSelect param="area" label="Area" allLabel="All areas" options={areaOptions} />
          <FilterSelect param="key" label="Switch" allLabel="All switches" options={keyOptions} />
        </FilterBar>
        <FilterChips
          filters={[
            { param: "area", label: "Area", options: areaOptions },
            { param: "key", label: "Switch", options: keyOptions },
          ]}
        />
        <FilterPendingRegion>
          <DataTable
            caption="Switch changes"
            rows={result.items}
            getRowId={(r) => String(r.id)}
            columns={[
              { id: "when", header: "When", nowrap: true, cell: (r) => <DateText value={r.occurredAt} mode="datetime" timeZone={timeZone} /> },
              {
                id: "switch",
                header: "Switch",
                primary: true,
                cell: (r) =>
                  isFeatureKey(r.key) ? (
                    <div className="min-w-0">
                      <Link href={`/admin/settings/modules#flag-${r.key}`} className="font-medium text-teal-strong underline-offset-2 hover:underline">
                        {featureShortName(r.key)}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        <code>{r.key}</code>
                      </p>
                    </div>
                  ) : (
                    <code className="text-sm">{r.key || "—"}</code>
                  ),
              },
              {
                id: "what",
                header: "What",
                cell: (r) => {
                  const change = describeChange(r);
                  return (
                    <div className="space-y-1">
                      <StatusBadge size="sm" tone={change.tone}>
                        {change.label}
                      </StatusBadge>
                      {change.detail ? <p className="text-xs text-muted-foreground">{change.detail}</p> : null}
                    </div>
                  );
                },
              },
              { id: "who", header: "By", cell: (r) => r.actorName ?? <span className="text-muted-foreground">{humanize(r.actorType)}</span> },
            ]}
            empty={<EmptyState icon={<History />} title="No changes yet" description="Switch changes appear here as soon as someone turns a switch on or off." />}
            footer={
              <Pagination
                pathname="/admin/settings/modules/history"
                searchParams={params}
                page={result.page}
                pageCount={result.pageCount}
                total={result.total}
                pageSize={result.pageSize}
                itemLabel="changes"
              />
            }
          />
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}
