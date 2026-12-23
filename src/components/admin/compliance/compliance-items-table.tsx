import { CalendarClock, ExternalLink } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { FileLink } from "@/components/files";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { markComplianceItemNotNeededAction, removeComplianceItemAction } from "@/modules/compliance/actions";
import { COMPLIANCE_KIND_LABELS, COMPLIANCE_REPEAT_LABELS, COMPLIANCE_STATUS_LABELS } from "@/modules/compliance/labels";
import type { ComplianceItemView } from "@/modules/compliance/queries";
import { dueBadge } from "@/modules/compliance/rules";
import type { ComplianceTab } from "@/modules/compliance/schemas";

import { ComplianceDoneForm, ComplianceItemForm, type ComplianceFormData } from "./compliance-item-form";

const NONE = (
  <span className="text-muted-foreground">
    <span aria-hidden="true">—</span>
    <span className="sr-only">None</span>
  </span>
);

const EMPTY: Record<ComplianceTab, { title: string; description: string }> = {
  upcoming: { title: "No dates coming up", description: "Add the renewal, filing, licence, insurance and guarantee dates you need to keep, with the date printed on each paper." },
  overdue: { title: "Nothing overdue", description: "Open dates whose day has passed show here until they are marked done or not needed." },
  done: { title: "Nothing done yet", description: "Dates marked done or not needed show here, latest first." },
};

function ItemActions({ item, data, canManage }: { item: ComplianceItemView; data: ComplianceFormData; canManage: boolean }) {
  if (!canManage) return null;
  const name = `${COMPLIANCE_KIND_LABELS[item.kind]}: ${item.title}`;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {item.status === "open" ? (
        <ActionDialog
          title={`Mark done: ${name}`}
          trigger={
            <Button size="sm" variant="outline">
              Mark done<span className="sr-only"> {name}</span>
            </Button>
          }
        >
          <ComplianceDoneForm item={item} today={data.today} />
        </ActionDialog>
      ) : null}
      <ActionDialog
        title={`Edit ${name}`}
        size="lg"
        trigger={
          <Button size="sm" variant="ghost">
            Edit<span className="sr-only"> {name}</span>
          </Button>
        }
      >
        <ComplianceItemForm item={item} data={data} />
      </ActionDialog>
      {item.status === "open" ? (
        <ActionButton
          action={markComplianceItemNotNeededAction.bind(null, { id: item.id })}
          variant="ghost"
          confirm={{ title: "Mark this date not needed?", description: "It moves to Done and no reminders are sent. A repeating date does not make its next one: add it yourself if it still applies later." }}
        >
          Not needed<span className="sr-only"> {name}</span>
        </ActionButton>
      ) : null}
      <ActionButton
        action={removeComplianceItemAction.bind(null, { id: item.id })}
        variant="ghost"
        confirm={{ title: "Remove this date?", description: "Use this for a date entered by mistake. It leaves the calendar and the reminders, and its file stops opening. The change stays in the audit log.", confirmLabel: "Remove date", destructive: true }}
      >
        Remove<span className="sr-only"> {name}</span>
      </ActionButton>
    </div>
  );
}

/** One tab of the compliance calendar; collapses to cards on small screens. */
export function ComplianceItemsTable({ items, tab, data, canManage }: { items: ComplianceItemView[]; tab: ComplianceTab; data: ComplianceFormData; canManage: boolean }) {
  const columns: DataTableColumn<ComplianceItemView>[] = [
    { id: "dueOn", header: "Date", nowrap: true, cell: (i) => <DateText value={i.dueOn} dateOnly /> },
    {
      id: "what",
      header: "What",
      primary: true,
      cell: (i) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium break-words text-foreground">{i.title}</p>
          <p className="text-sm text-muted-foreground">
            {COMPLIANCE_KIND_LABELS[i.kind]}
            {i.reference ? ` · Ref ${i.reference}` : ""}
            {i.authority ? ` · ${i.authority}` : ""}
          </p>
          {i.notes ? <p className="text-xs break-words whitespace-pre-line text-muted-foreground">{i.notes}</p> : null}
        </div>
      ),
    },
    {
      id: "state",
      header: "State",
      cell: (i) => {
        if (i.due) {
          const badge = dueBadge(i.due);
          return (
            <StatusBadge size="sm" tone={badge.tone} srPrefix="State:">
              {badge.label}
            </StatusBadge>
          );
        }
        return (
          <span className="space-y-0.5">
            <StatusBadge size="sm" tone={i.status === "done" ? "success" : "neutral"} srPrefix="State:">
              {COMPLIANCE_STATUS_LABELS[i.status]}
            </StatusBadge>
            {i.doneOn ? (
              <span className="block text-xs text-muted-foreground">
                <DateText value={i.doneOn} dateOnly />
                {i.doneByName ? `, ${i.doneByName}` : ""}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: "repeat",
      header: "Repeats",
      cell: (i) => (
        <span className="text-sm">
          {COMPLIANCE_REPEAT_LABELS[i.repeat]}
          {i.status === "open" ? <span className="block text-xs text-muted-foreground">Reminders from {i.remindDays} days before</span> : null}
        </span>
      ),
    },
    { id: "owner", header: "In charge", cell: (i) => i.ownerName ?? NONE },
    { id: "amount", header: "Amount", align: "right", nowrap: true, cell: (i) => (i.amountMinor != null && i.currency ? <MoneyText amountMinor={i.amountMinor} currency={i.currency} tabular /> : NONE) },
    {
      id: "links",
      header: "Papers and links",
      cell: (i) =>
        i.file || i.officialUrl ? (
          <span className="flex flex-col gap-1 text-sm">
            {i.file ? (
              <FileLink file={i.file} showMeta={false}>
                Proof<span className="sr-only"> for {i.title}</span>
              </FileLink>
            ) : null}
            {i.officialUrl ? (
              <a href={i.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4">
                Official page
                <ExternalLink aria-hidden="true" className="size-3.5" />
                <span className="sr-only"> for {i.title} (opens in a new tab)</span>
              </a>
            ) : null}
          </span>
        ) : (
          NONE
        ),
    },
    { id: "actions", header: <span className="sr-only">Actions</span>, mobileLabel: "Actions", align: "right", cell: (i) => <ItemActions item={i} data={data} canManage={canManage} /> },
  ];
  return (
    <DataTable
      caption={`Compliance dates: ${tab === "upcoming" ? "upcoming" : tab === "overdue" ? "overdue" : "done and not needed"}`}
      rows={items}
      getRowId={(i) => i.id}
      bordered={false}
      columns={columns}
      hiddenColumns={canManage ? undefined : ["actions"]}
      empty={<EmptyState icon={<CalendarClock />} size="sm" variant="plain" title={EMPTY[tab].title} description={EMPTY[tab].description} />}
    />
  );
}
