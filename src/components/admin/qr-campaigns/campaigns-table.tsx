import { QrCode } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { campaignAdminPath, QR_CAMPAIGN_KIND_LABELS, QR_CAMPAIGN_STATUS_LABELS, QR_CAMPAIGN_STATUS_TONES, QR_CAMPAIGNS_PATH } from "@/modules/qr-campaigns/labels";
import { campaignLinkUrl } from "@/modules/qr-campaigns/qr";
import type { CampaignListItem } from "@/modules/qr-campaigns/queries";

import { ShortLink } from "./short-link";

const NONE = (
  <span className="text-muted-foreground">
    <span aria-hidden="true">—</span>
    <span className="sr-only">None</span>
  </span>
);

function Num({ value }: { value: number }): ReactNode {
  return <span className="tabular-nums">{value.toLocaleString("en-IN")}</span>;
}

/**
 * Campaigns with their counts. Money stays in each campaign's own currency: costs and the cost per CV are never added
 * across campaigns or currencies.
 */
export function CampaignsTable({ items, filtered, canEdit }: { items: CampaignListItem[]; filtered: boolean; canEdit: boolean }) {
  const columns: DataTableColumn<CampaignListItem>[] = [
    {
      id: "name",
      header: "Campaign",
      primary: true,
      cell: (c) => (
        <div className="min-w-40">
          <Link href={campaignAdminPath(c.id)} className="font-medium text-foreground underline-offset-4 hover:underline">
            {c.name}
          </Link>
          {c.place ? <p className="text-xs text-muted-foreground">{c.place}</p> : null}
        </div>
      ),
    },
    { id: "kind", header: "Where", cell: (c) => QR_CAMPAIGN_KIND_LABELS[c.kind] },
    {
      id: "status",
      header: "Status",
      cell: (c) => (
        <StatusBadge tone={QR_CAMPAIGN_STATUS_TONES[c.status]} size="sm" dot>
          {QR_CAMPAIGN_STATUS_LABELS[c.status]}
        </StatusBadge>
      ),
    },
    { id: "link", header: "Short link", cell: (c) => <ShortLink code={c.code} url={campaignLinkUrl(c.code)} /> },
    { id: "qrVisits", header: "QR visits", align: "right", cell: (c) => <Num value={c.qrVisits} /> },
    { id: "linkVisits", header: "Link visits", align: "right", cell: (c) => <Num value={c.linkVisits} /> },
    { id: "cvs", header: "CVs", align: "right", cell: (c) => <Num value={c.cvs} /> },
    { id: "bookings", header: "Bookings", align: "right", cell: (c) => <Num value={c.bookings} /> },
    { id: "callBacks", header: "Call-backs", align: "right", cell: (c) => <Num value={c.callBacks} /> },
    { id: "cost", header: "Cost", align: "right", nowrap: true, cell: (c) => (c.costMinor === null ? NONE : <MoneyText amountMinor={c.costMinor} currency={c.costCurrency} tabular />) },
    {
      id: "costPerCv",
      header: "Cost per CV",
      align: "right",
      nowrap: true,
      cell: (c) => (c.costPerCvMinor === null ? NONE : <MoneyText amountMinor={c.costPerCvMinor} currency={c.costCurrency} tabular />),
    },
  ];

  return (
    <DataTable
      caption="QR campaigns with visits, CVs, bookings and call-backs"
      rows={items}
      getRowId={(c) => c.id}
      columns={columns}
      empty={
        <EmptyState
          icon={<QrCode />}
          title={filtered ? "No campaigns match" : "No campaigns yet"}
          description={
            filtered
              ? "Try another status or place, or clear the filters."
              : "Make one campaign for each poster, newspaper ad or visit. Each gets its own QR code and short link, so you can see which one brings CVs."
          }
          primaryAction={!filtered && canEdit ? { label: "New campaign", href: `${QR_CAMPAIGNS_PATH}/new` } : undefined}
        />
      }
    />
  );
}
