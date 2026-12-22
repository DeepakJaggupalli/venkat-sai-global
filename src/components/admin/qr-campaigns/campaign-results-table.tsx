import Link from "next/link";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import type { QrCampaignResultKind } from "@/db/schema/qr-campaigns";
import { QR_CAMPAIGN_RESULT_LABELS } from "@/modules/qr-campaigns/labels";
import type { CampaignResultItem } from "@/modules/qr-campaigns/queries";

/** Admin list path of each result kind (the record is <path>/<id>), or null when the viewer may not open it: the code is then shown as text. */
export type ResultLinks = Record<QrCampaignResultKind, string | null>;

/** CVs, bookings and call-backs that came after the campaign link, newest first, by reference code only. */
export function CampaignResultsTable({ results, links, timeZone }: { results: CampaignResultItem[]; links: ResultLinks; timeZone: string }) {
  const columns: DataTableColumn<CampaignResultItem>[] = [
    { id: "kind", header: "What", primary: true, cell: (r) => QR_CAMPAIGN_RESULT_LABELS[r.kind] },
    { id: "date", header: "Date", nowrap: true, cell: (r) => <DateText value={r.createdAt} mode="datetime" timeZone={timeZone} /> },
    {
      id: "code",
      header: "Reference",
      cell: (r) => {
        if (!r.code || !r.targetId) return <span className="text-muted-foreground">Record erased</span>;
        const base = links[r.kind];
        const href = base ? `${base}/${r.targetId}` : null;
        return href ? (
          <Link href={href} className="font-mono text-xs text-teal-strong underline-offset-4 hover:underline">
            {r.code}
          </Link>
        ) : (
          <span className="font-mono text-xs">{r.code}</span>
        );
      },
    },
  ];
  return (
    <DataTable
      caption="Results of this campaign"
      rows={results}
      getRowId={(r) => r.id}
      columns={columns}
      empty={<EmptyState size="sm" title="No results yet" description="CVs, bookings and call-backs sent after someone opened this campaign's link appear here." />}
    />
  );
}
