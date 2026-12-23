import type { Metadata } from "next";
import Link from "next/link";

import { PrintButton } from "@/components/public/seo-landing/print-button";
import { PageHeader } from "@/components/shared/page-header";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { loadDataMap, type DataMapRow } from "@/modules/privacy/data-map";
import { requireFeature } from "@/modules/settings/feature-gate";

import { DEDICATED_GROUPS } from "../../settings/_lib/catalog";

export const metadata: Metadata = { title: "Data map" };

const CELL = "border-b border-border px-3 py-2 text-left align-top";

/** Same anchor rule as the settings group cards (`group-<slug>`); groups with their own page link there. */
function settingHref(group: string): string {
  return DEDICATED_GROUPS[group]?.href ?? `/admin/settings#group-${group.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

/**
 * Privacy data map: what each feature keeps and for how long, read from the code's retention settings and constants
 * (src/modules/privacy/data-map.ts). Table names and periods only, never personal data. Printable.
 */
export default async function DataMapPage() {
  const ctx = await requireStaff("privacy.requests");
  await requireFeature("privacy.data_map");
  const rows = await loadDataMap();
  const canSettings = staffCan(ctx, "settings.view");
  const areas = [...new Set(rows.map((r) => r.area))];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data map"
        description="What each feature keeps and for how long, read from the settings and the code. Switching a feature off never stops its deletion task."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Privacy requests", href: "/admin/privacy" }, { label: "Data map" }]}
        actions={<PrintButton label="Print or save as PDF" />}
      />
      <p className="text-sm text-muted-foreground">
        &ldquo;Kept until staff delete it&rdquo; means the code has no automatic delete for it. &ldquo;Kept by law&rdquo; rows stay after a deletion request (the
        reasons listed are the ones the erase form records).
      </p>
      <div className="overflow-x-auto rounded-xl border border-border bg-white">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <caption className="sr-only">What each feature keeps, where, for how long, the task that deletes it and its switch</caption>
          <thead className="bg-surface-subtle">
            <tr>
              <th scope="col" className={CELL}>
                What is kept
              </th>
              <th scope="col" className={CELL}>
                Tables
              </th>
              <th scope="col" className={CELL}>
                Kept for
              </th>
              <th scope="col" className={CELL}>
                Deleted by
              </th>
              <th scope="col" className={CELL}>
                Switch
              </th>
            </tr>
          </thead>
          {areas.map((area) => (
            <tbody key={area}>
              <tr>
                <th scope="rowgroup" colSpan={5} className={`${CELL} bg-muted/40 font-heading font-semibold`}>
                  {area}
                </th>
              </tr>
              {rows
                .filter((r) => r.area === area)
                .map((r) => (
                  <DataMapTableRow key={`${r.area}:${r.what}`} row={r} canSettings={canSettings} />
                ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

function DataMapTableRow({ row, canSettings }: { row: DataMapRow; canSettings: boolean }) {
  return (
    <tr>
      <th scope="row" className={`${CELL} font-medium`}>
        {row.what}
      </th>
      <td className={CELL}>
        <span className="font-mono text-xs break-words">{row.where.join(", ")}</span>
      </td>
      <td className={CELL}>
        <span className="block font-medium">{row.period}</span>
        {row.basis ? <span className="block text-xs text-muted-foreground">{row.basis}</span> : null}
        {row.settingGroup && canSettings ? (
          <Link href={settingHref(row.settingGroup)} className="text-xs font-medium underline underline-offset-2 print:hidden">
            Change in {DEDICATED_GROUPS[row.settingGroup]?.label ?? row.settingGroup} settings
          </Link>
        ) : null}
      </td>
      <td className={CELL}>
        {row.cleanupTask ? (
          <>
            <span className="block font-mono text-xs">{row.cleanupTask}</span>
            {row.cleanupEvery ? <span className="block text-xs text-muted-foreground">{row.cleanupEvery}</span> : null}
          </>
        ) : (
          <span className="text-muted-foreground">No automatic task</span>
        )}
      </td>
      <td className={CELL}>{row.featureOn === null ? "No switch" : row.featureOn ? "On" : "Off"}</td>
    </tr>
  );
}
