import type { Metadata } from "next";

import { AccountsDownloadForm, type AccountsSheetChoice } from "@/components/admin/accounts-export/download-form";
import { AccountsPeriodForm } from "@/components/admin/accounts-export/period-form";
import { AccountsTotalsTable } from "@/components/admin/accounts-export/totals-table";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { sp, type SearchParams } from "@/lib/http";
import { accountsSummary } from "@/modules/accounts-export/queries";
import {
  ACCOUNTS_DOWNLOAD_PATH,
  ACCOUNTS_EXPORT_FEATURE,
  ACCOUNTS_EXPORT_PATH,
  ACCOUNTS_EXPORT_PERMISSION,
  ACCOUNTS_MAX_MONTHS,
  ACCOUNTS_SHEET_LABELS,
  availableParts,
  availableSheets,
  OFFICE_BOOK_PERMISSION,
  PER_CURRENCY_NOTE,
  resolvePeriod,
  rowCap,
  sheetCounts,
  TAX_AS_RECORDED_NOTE,
  totalsLines,
  type AccountsParts,
  type AccountsSheet,
} from "@/modules/accounts-export/rules";
import { accountsPeriodSchema } from "@/modules/accounts-export/schemas";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { platformZone } from "@/modules/requirement-costs/access";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

import { SettingsGroupCard } from "../../settings/_components/settings-group-card";
import { loadSettingStates } from "../../settings/_lib/settings-admin";
import { COMMERCIAL_CRUMB } from "../_lib/nav";

export const metadata: Metadata = { title: "Accounts export" };

const SETTING_KEYS = ["accounts.sales_ledger", "accounts.receipt_ledger", "accounts.expense_ledger", "accounts.max_rows"] as const;

/** What each sheet holds, for the tick list. */
function sheetNote(sheet: AccountsSheet, parts: AccountsParts): string {
  if (sheet === "invoices") return "Invoices and credit notes issued in the period. Void documents are listed but not counted.";
  if (sheet === "payments") return parts.payments?.upi ? "Invoice payments received and confirmed UPI payments." : "Invoice payments received (UPI payments are switched off).";
  const expenses = parts.expenses;
  if (expenses?.office && expenses.costs) return "The office expense book and the costs recorded on requirements. Cash put into petty cash is listed as a transfer.";
  if (expenses?.office) return "The office expense book only (costs per requirement are switched off).";
  return "Costs recorded on requirements only (the office expense book is switched off or not open to you).";
}

/**
 * /admin/commercial/accounts-export — one month (or up to 12) of invoices, payments received and expenses for the
 * accountant: a preview of the totals per currency and the Excel / Tally CSV download. Read-only (commercial.reports).
 */
export default async function AccountsExportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(ACCOUNTS_EXPORT_PERMISSION);
  await requireFeature(ACCOUNTS_EXPORT_FEATURE);
  const params = await searchParams;
  const today = todayInZone(platformZone());
  const asked = accountsPeriodSchema.safeParse({ month: sp(params, "month"), from: sp(params, "from"), to: sp(params, "to") });
  const rangeError = asked.success ? undefined : asked.error.issues[0]?.message;
  const period = resolvePeriod(asked.success ? asked.data : {}, today);

  const on = await enabledFeatures();
  const parts = availableParts(on, staffCan(staff, OFFICE_BOOK_PERMISSION));
  const sheets = availableSheets(parts);
  const [summary, maxRowsSetting, settingStates] = await Promise.all([accountsSummary(staff, period, parts), getSetting("accounts.max_rows"), loadSettingStates(SETTING_KEYS)]);
  const maxRows = rowCap(maxRowsSetting);
  const counts = sheetCounts(summary);
  const lines = totalsLines(summary, sheets);
  const choices: AccountsSheetChoice[] = sheets.map((sheet) => ({
    sheet,
    entries: counts[sheet],
    note:
      counts[sheet] > maxRows
        ? `Only the first ${maxRows.toLocaleString("en-IN")} of ${counts[sheet].toLocaleString("en-IN")} rows fit in the file (the totals still count all of them). Choose a shorter period or raise the row limit below.`
        : sheetNote(sheet, parts),
  }));
  const cut = choices.filter((c) => c.entries > maxRows);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts export"
        description="Invoices, payments received and expenses of a month for your accountant, as an Excel file or a Tally-friendly CSV. Nothing is changed and no file is kept."
        breadcrumbs={[COMMERCIAL_CRUMB, { label: "Accounts export" }]}
      />

      <SectionCard title="Period" description={`Showing ${period.label}. Invoices count by issue date, payments by the date received, expenses by the date paid.`}>
        <AccountsPeriodForm action={ACCOUNTS_EXPORT_PATH} month={period.month ?? period.to.slice(0, 7)} from={period.from} to={period.to} maxMonths={ACCOUNTS_MAX_MONTHS} error={rangeError} />
      </SectionCard>

      {sheets.length ? (
        <>
          {cut.length ? (
            <Callout tone="warning" title="Some sheets will be cut short">
              {cut.map((c) => `${ACCOUNTS_SHEET_LABELS[c.sheet]}: ${c.entries.toLocaleString("en-IN")} rows`).join("; ")}. That is more than the {maxRows.toLocaleString("en-IN")} rows a sheet holds. The file says so on the cut sheet.
            </Callout>
          ) : null}

          <SectionCard title={`Totals per currency, ${period.label}`} description={`${PER_CURRENCY_NOTE} ${TAX_AS_RECORDED_NOTE}`} flush>
            <AccountsTotalsTable lines={lines} periodLabel={period.label} />
          </SectionCard>

          <SectionCard title="Download" description="The file is made when you click and is not stored. Each download is recorded in the audit log.">
            <AccountsDownloadForm action={ACCOUNTS_DOWNLOAD_PATH} period={period.month ? { month: period.month } : { from: period.from, to: period.to }} choices={choices} tally={parts.tally} />
          </SectionCard>
        </>
      ) : (
        <Callout tone="info" title="Nothing to export">
          Every part of the accounts export is switched off or not open to you. Turn on invoices, payments or expenses for the accounts export in Feature switches.
        </Callout>
      )}

      <SettingsGroupCard
        group="Accounts export"
        title="Accounts export settings"
        description="Tally ledger names for the CSV (exactly as named in your Tally company; blank leaves the Ledger column blank) and the most rows a sheet holds."
        keys={[...SETTING_KEYS]}
        states={settingStates}
        canEdit={staffCan(staff, "settings.manage")}
        currencies={[]}
        countries={[]}
      />

      <p className="text-xs text-muted-foreground">
        Payments from workers for placement never appear here: candidates never pay placement fees.
        {parts.payments?.upi ? " Training, trade test and resume service fees paid by UPI are listed as UPI payments with their purpose." : null}
      </p>
    </div>
  );
}
