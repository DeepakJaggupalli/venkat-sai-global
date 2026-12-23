import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TelegramAlertsOverview } from "@/modules/telegram-alerts/queries";

/** Active subscribers by chosen trade and by chosen country (counts only, never a chat id). */

function CountTable({ caption, label, rows, anyLabel, anyCount }: { caption: string; label: string; rows: { key: string; name: string; subscribers: number }[]; anyLabel: string; anyCount: number }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <caption className="px-4 pt-3 text-left text-sm font-medium text-foreground">{caption}</caption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{label}</TableHead>
            <TableHead scope="col" className="text-right">
              Active workers
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableHead scope="row" className="font-normal text-muted-foreground">
              {anyLabel}
            </TableHead>
            <TableCell className="text-right tabular-nums">{anyCount}</TableCell>
          </TableRow>
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableHead scope="row" className="font-normal capitalize text-foreground">
                {row.name}
              </TableHead>
              <TableCell className="text-right tabular-nums">{row.subscribers}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function SubscriberTables({ overview }: { overview: TelegramAlertsOverview }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <CountTable
        caption="By trade (a worker can pick up to 10)"
        label="Trade"
        anyLabel="Any trade (nothing picked)"
        anyCount={overview.anyTrade}
        rows={overview.byTrade.map((r) => ({ key: r.trade, name: r.trade, subscribers: r.subscribers }))}
      />
      <CountTable
        caption="By country (a worker can pick up to 10)"
        label="Country"
        anyLabel="Any country (nothing picked)"
        anyCount={overview.anyCountry}
        rows={overview.byCountry.map((r) => ({ key: r.code, name: r.name, subscribers: r.subscribers }))}
      />
    </div>
  );
}
