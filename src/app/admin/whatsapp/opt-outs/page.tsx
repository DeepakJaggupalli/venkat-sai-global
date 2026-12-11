import { Ban } from "lucide-react";
import type { Metadata } from "next";

import { ActionButton } from "@/components/admin/action-button";
import { AddNumberOptOutDialog } from "@/components/admin/whatsapp-batches/opt-out-forms";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { removeOptOutAction } from "@/modules/whatsapp-batches/actions";
import { listOptOuts } from "@/modules/whatsapp-batches/opt-out-service";
import { BATCH_PERMISSIONS, OPT_OUT_REASON_LABELS, OPT_OUT_SCOPE_LABELS, OPT_OUTS_PATH, WHATSAPP_PATH } from "@/modules/whatsapp-batches/rules";
import { batchListFiltersSchema } from "@/modules/whatsapp-batches/schemas";

import { staffTimeZone } from "../../pipeline/_shared/server";

export const metadata: Metadata = { title: "WhatsApp opt-outs" };

/**
 * Numbers that asked us to stop WhatsApp messages (or were wrong). Batches leave them out. People Portal accounts that
 * turned WhatsApp updates or job alerts off are left out as well, without being listed here.
 */
export default async function WhatsappOptOutsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.whatsapp_batches");
  const ctx = await requireStaff([...BATCH_PERMISSIONS]);
  const sp = await searchParams;
  const { page } = batchListFiltersSchema.pick({ page: true }).parse({ page: sp.page });
  const list = await listOptOuts(ctx, page);
  const tz = staffTimeZone(ctx);

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp opt-outs"
        description="Numbers on this list are left out of every batch (or of job alerts only). People who turned WhatsApp off in their People Portal account are left out too, without being listed here."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "WhatsApp messages", href: WHATSAPP_PATH }, { label: "Opt-outs" }]}
        actions={<AddNumberOptOutDialog />}
      />
      {list.items.length ? (
        <div className="rounded-xl border border-border bg-card" data-testid="whatsapp-opt-out-list">
          <Table>
            <caption className="sr-only">Opted-out numbers</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Stops</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Recorded</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-mono text-xs">{o.phoneMasked}</TableCell>
                  <TableCell>
                    <StatusBadge size="sm" tone={o.scope === "all" ? "danger" : "warning"}>
                      {OPT_OUT_SCOPE_LABELS[o.scope]}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>{OPT_OUT_REASON_LABELS[o.reason]}</TableCell>
                  <TableCell className="text-sm">
                    <DateText value={o.updatedAt} timeZone={tz} />
                    <span className="block text-xs text-muted-foreground">by {o.recordedByName ?? "a former staff member"}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <ActionButton
                      action={removeOptOutAction.bind(null, { id: o.id })}
                      variant="ghost"
                      testId="whatsapp-opt-out-remove"
                      confirm={{
                        title: `Remove ${o.phoneMasked} from the list?`,
                        description: "Only do this when the person asks to get our WhatsApp messages again. Staff batches can then include this number.",
                        confirmLabel: "Remove",
                        destructive: true,
                      }}
                    >
                      Remove<span className="sr-only"> {o.phoneMasked}</span>
                    </ActionButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState icon={<Ban />} title="No opt-outs" description="When someone replies STOP or asks us to stop, mark them in a batch or add the number here." />
      )}
      <Pagination pathname={OPT_OUTS_PATH} searchParams={sp} page={list.page} pageCount={list.pageCount} total={list.total} pageSize={list.pageSize} itemLabel="numbers" />
    </div>
  );
}
