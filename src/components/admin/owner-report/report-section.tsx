import Link from "next/link";
import type { ReactNode } from "react";

import { SectionCard } from "@/components/dashboard";
import { MoneyText } from "@/components/shared/money-text";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/format";
import { changeLabel, changeText, moneyChangeLabel, moneyChangeText } from "@/modules/owner-report/sections";
import type { MoneyRow, ReportMetric, ReportRange, ReportSection } from "@/modules/owner-report/types";

type Props = { section: ReportSection; range: Pick<ReportRange, "columns" | "prevLabel"> };

const NUM = "text-right tabular-nums";
/** Change is neutral text: "more" is not always good (more help requests), so no green or red. */
const CHANGE = "text-right tabular-nums text-muted-foreground";

function ItemCell({ label, href, suffix }: { label: string; href: string | null; suffix?: string }) {
  const text = suffix ? `${label} (${suffix})` : label;
  return (
    <TableHead scope="row" className="h-auto py-2.5 font-normal whitespace-normal text-foreground">
      {href ? (
        <Link href={href} className="font-medium text-accent-text underline-offset-4 hover:underline print:text-foreground print:no-underline">
          {text}
        </Link>
      ) : (
        text
      )}
    </TableHead>
  );
}

function NotCompared() {
  return (
    <>
      <span aria-hidden="true">-</span>
      <span className="sr-only">Not compared (a figure for now)</span>
    </>
  );
}

function Money({ total, currency }: { total: { count: number; amountMinor: number }; currency: string }) {
  return (
    <span className="inline-flex flex-col items-end">
      <MoneyText amountMinor={total.amountMinor} currency={currency} tabular />
      <span className="text-xs text-muted-foreground">{total.count === 1 ? "1 item" : `${total.count} items`}</span>
    </span>
  );
}

function moneyRows(m: Extract<ReportMetric, { rows: MoneyRow[] }>, prevLabel: string): ReactNode[] {
  if (!m.rows.length) {
    return [
      <TableRow key={m.key} data-metric={m.key}>
        <ItemCell label={m.label} href={null} />
        <TableCell className={NUM}>None</TableCell>
        <TableCell className={NUM}>{m.kind === "money_now" ? <NotCompared /> : "None"}</TableCell>
        <TableCell className={CHANGE}>{m.kind === "money_now" ? <NotCompared /> : "Same"}</TableCell>
      </TableRow>,
    ];
  }
  return m.rows.map((r) => (
    <TableRow key={`${m.key}:${r.currency}`} data-metric={m.key} data-currency={r.currency}>
      <ItemCell label={m.label} href={r.href} suffix={m.kind === "money_now" ? `${r.currency}, now` : r.currency} />
      <TableCell className={NUM}>
        <Money total={r.current} currency={r.currency} />
      </TableCell>
      <TableCell className={NUM}>{r.previous ? <Money total={r.previous} currency={r.currency} /> : <NotCompared />}</TableCell>
      <TableCell className={CHANGE}>
        {r.previous ? (
          <>
            <span aria-hidden="true">{moneyChangeText(r.current.amountMinor, r.previous.amountMinor, r.currency, formatMoney)}</span>
            <span className="sr-only">{moneyChangeLabel(r.current.amountMinor, r.previous.amountMinor, r.currency, prevLabel, formatMoney)}</span>
          </>
        ) : (
          <NotCompared />
        )}
      </TableCell>
    </TableRow>
  ));
}

function metricRows(m: ReportMetric, prevLabel: string): ReactNode[] {
  if ("rows" in m) return moneyRows(m, prevLabel);
  if (m.kind === "now") {
    return [
      <TableRow key={m.key} data-metric={m.key}>
        <ItemCell label={m.label} href={m.href} />
        <TableCell className={NUM}>
          <span className="font-semibold">{m.current}</span> <span className="text-xs text-muted-foreground">now</span>
        </TableCell>
        <TableCell className={NUM}>
          <NotCompared />
        </TableCell>
        <TableCell className={CHANGE}>
          <NotCompared />
        </TableCell>
      </TableRow>,
    ];
  }
  return [
    <TableRow key={m.key} data-metric={m.key}>
      <ItemCell label={m.label} href={m.href} />
      <TableCell className={`${NUM} font-semibold`} data-testid={`metric-${m.key}`}>
        {m.current}
      </TableCell>
      <TableCell className={NUM}>{m.previous}</TableCell>
      <TableCell className={CHANGE}>
        <span aria-hidden="true">{changeText(m.current, m.previous)}</span>
        <span className="sr-only">{changeLabel(m.current, m.previous, prevLabel)}</span>
      </TableCell>
    </TableRow>,
  ];
}

/** One section of the report: a table of figures (this period, the period before and the change). Server component. */
export function ReportSectionCard({ section, range }: Props) {
  return (
    <SectionCard id={`report-${section.key}`} title={section.title} description={section.description} className="break-inside-avoid-page print:rounded-none print:border-0 print:shadow-none">
      <Table data-testid={`report-section-${section.key}`}>
        <TableCaption className="sr-only">{section.title}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="w-1/2">
              Item
            </TableHead>
            <TableHead scope="col" className={NUM}>
              {range.columns.current}
            </TableHead>
            <TableHead scope="col" className={NUM}>
              {range.columns.previous}
            </TableHead>
            <TableHead scope="col" className={NUM}>
              Change
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{section.metrics.flatMap((m) => metricRows(m, range.prevLabel))}</TableBody>
      </Table>
    </SectionCard>
  );
}
