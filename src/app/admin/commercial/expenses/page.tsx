import { ChevronLeft, ChevronRight, Download, Plus, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionDialog } from "@/components/admin/action-dialog";
import { CategoryTotalsTable } from "@/components/admin/office-expenses/category-totals-table";
import { ExpenseEntriesTable } from "@/components/admin/office-expenses/expense-entries-table";
import { ExpenseForm, type OfficeExpenseFormData } from "@/components/admin/office-expenses/expense-form";
import { OfficeExpenseExportForm } from "@/components/admin/office-expenses/export-form";
import { MonthTotalsTable } from "@/components/admin/office-expenses/month-totals-table";
import { PettyCashForm } from "@/components/admin/office-expenses/petty-cash-form";
import { Callout } from "@/components/shared/callout";
import { FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { PER_CURRENCY_RULE, REQUIREMENT_COST_RULE } from "@/modules/office-expenses/labels";
import { defaultExpenseCurrency, earliestExpenseMonth, getCategoryAmounts, getMonthlySums, listMonthExpenses } from "@/modules/office-expenses/queries";
import {
  MONTH_ENTRY_LIMIT,
  MONTH_PICKER_LIMIT,
  monthLabel,
  monthOf,
  monthRange,
  monthsBack,
  monthsBetween,
  OFFICE_EXPENSES_EXPORT_FEATURE,
  OFFICE_EXPENSES_FEATURE,
  OFFICE_EXPENSES_PATH,
  OFFICE_EXPENSES_PERMISSION,
  OFFICE_EXPENSES_RECEIPTS_FEATURE,
  shiftMonth,
} from "@/modules/office-expenses/rules";
import { monthParamSchema } from "@/modules/office-expenses/schemas";
import { categoryTotals, monthlyTotals } from "@/modules/office-expenses/totals";
import { platformZone } from "@/modules/requirement-costs/access";
import { REQUIREMENT_COSTS_FEATURE, REQUIREMENT_COSTS_READ } from "@/modules/requirement-costs/rules";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { currencyOptions } from "@/modules/taxonomy/queries";
import { todayInZone } from "@/modules/training/rules";

import { SettingsGroupCard } from "../../settings/_components/settings-group-card";
import { loadSettingStates } from "../../settings/_lib/settings-admin";
import { COMMERCIAL_CRUMB } from "../_lib/nav";

export const metadata: Metadata = { title: "Office expenses" };

const monthHref = (month: string, current: string) => (month === current ? OFFICE_EXPENSES_PATH : `${OFFICE_EXPENSES_PATH}?month=${month}`);

/**
 * /admin/commercial/expenses — the owner's book of office running costs and petty cash (commercial.office_expenses):
 * one month's entries, what the money went on, and monthly totals per currency with the petty cash balance.
 */
export default async function OfficeExpensesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(OFFICE_EXPENSES_PERMISSION);
  await requireFeature(OFFICE_EXPENSES_FEATURE);
  const params = await searchParams;
  const today = todayInZone(platformZone());
  const currentMonth = monthOf(today);
  const asked = monthParamSchema.parse(sp(params, "month"));
  // Entries cannot be dated in the future, so a later month is shown as this month.
  const month = asked && asked < currentMonth ? asked : currentMonth;
  const monthName = monthLabel(month);

  const [entries, sums, categories, earliest, currencies, defaultCurrency, monthsShown, on, settingStates] = await Promise.all([
    listMonthExpenses(staff, month),
    getMonthlySums(staff, currentMonth),
    getCategoryAmounts(staff, month),
    earliestExpenseMonth(staff),
    currencyOptions(),
    defaultExpenseCurrency(),
    getSetting("office_expenses.months_shown"),
    enabledFeatures(),
    loadSettingStates(["office_expenses.months_shown"]),
  ]);

  const formData: OfficeExpenseFormData = {
    currencies,
    defaultCurrency,
    today,
    receipts: on.has(OFFICE_EXPENSES_RECEIPTS_FEATURE),
    profitHref: on.has(REQUIREMENT_COSTS_FEATURE) && staffCan(staff, REQUIREMENT_COSTS_READ) ? "/admin/commercial/profit" : null,
  };
  const firstMonth = earliest && earliest < month ? earliest : month;
  const pickerOptions = monthsBetween(firstMonth, currentMonth, MONTH_PICKER_LIMIT)
    .filter((m) => m !== currentMonth)
    .map((m) => ({ value: m, label: monthLabel(m) }));
  const previous = shiftMonth(month, -1);
  const next = month < currentMonth ? shiftMonth(month, 1) : null;
  const range = monthRange(month);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Office expenses"
        description="The office's own running costs and the petty cash box, month by month. Only you and people you give access to can see this book."
        breadcrumbs={[COMMERCIAL_CRUMB, { label: "Office expenses" }]}
        actions={[
          <ActionDialog
            key="expense"
            title="Add an expense"
            size="lg"
            trigger={
              <Button>
                <Plus aria-hidden="true" />
                Add expense
              </Button>
            }
          >
            <ExpenseForm data={formData} />
          </ActionDialog>,
          <ActionDialog
            key="petty-cash"
            title="Cash into petty cash"
            trigger={
              <Button variant="outline">
                <Wallet aria-hidden="true" />
                Cash into petty cash
              </Button>
            }
          >
            <PettyCashForm data={formData} />
          </ActionDialog>,
          ...(on.has(OFFICE_EXPENSES_EXPORT_FEATURE)
            ? [
                <ActionDialog
                  key="excel"
                  title="Download Excel"
                  trigger={
                    <Button variant="outline">
                      <Download aria-hidden="true" />
                      Download Excel
                    </Button>
                  }
                >
                  <OfficeExpenseExportForm action={`${OFFICE_EXPENSES_PATH}/export`} from={range.from} to={range.to} />
                </ActionDialog>,
              ]
            : []),
        ]}
      />

      {currencies.length ? null : (
        <Callout tone="warning" title="No active currency">
          Add or switch on a currency in Settings, Taxonomies before recording expenses.
        </Callout>
      )}

      <FilterScope>
        <nav aria-label="Choose a month" className="flex flex-wrap items-end gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={monthHref(previous, currentMonth)}>
              <ChevronLeft aria-hidden="true" />
              {monthLabel(previous)}
            </Link>
          </Button>
          <FilterSelect param="month" label="Month" options={pickerOptions} allLabel={`This month (${monthLabel(currentMonth)})`} />
          {next ? (
            <Button asChild variant="outline" size="sm">
              <Link href={monthHref(next, currentMonth)}>
                {monthLabel(next)}
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          ) : null}
        </nav>
        <FilterPendingRegion>
          <div className="mt-4 space-y-6">
            {entries.total > entries.items.length ? (
              <Callout tone="info" title={`Showing the first ${MONTH_ENTRY_LIMIT.toLocaleString("en-IN")} entries`}>
                {monthName} has {entries.total.toLocaleString("en-IN")} entries. The totals below count all of them; download Excel to see every entry.
              </Callout>
            ) : null}
            <SectionCard title={`${monthName} (${entries.total})`} description={REQUIREMENT_COST_RULE} flush>
              <ExpenseEntriesTable entries={entries.items} data={formData} monthName={monthName} />
            </SectionCard>
            <SectionCard title={`What the money went on, ${monthName}`} description={PER_CURRENCY_RULE} flush>
              <CategoryTotalsTable table={categoryTotals(categories)} monthName={monthName} />
            </SectionCard>
          </div>
        </FilterPendingRegion>
      </FilterScope>

      <SectionCard
        title="Monthly totals"
        description={`The last ${monthsShown} ${monthsShown === 1 ? "month" : "months"}, one column per currency. ${PER_CURRENCY_RULE} The petty cash balance carries over from month to month.`}
        flush
      >
        <MonthTotalsTable table={monthlyTotals(sums, monthsBack(currentMonth, monthsShown))} />
      </SectionCard>

      <SettingsGroupCard
        group="Office expenses"
        title="Office expense book settings"
        description="How many months the monthly totals table shows."
        keys={["office_expenses.months_shown"]}
        states={settingStates}
        canEdit={staffCan(staff, "settings.manage")}
        currencies={[]}
        countries={[]}
      />

      <p className="text-xs text-muted-foreground">
        Amounts are recorded as paid. Payments from workers never appear here: candidates never pay placement fees. Removed entries stop counting but stay in the
        audit log.
      </p>
    </div>
  );
}
