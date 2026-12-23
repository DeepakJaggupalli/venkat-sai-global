import { CalendarRange } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Period picker of the accounts export: one month, or a date range of at most `maxMonths` months. Plain GET forms on
 * the page itself (work without JavaScript); the page and the download route validate the values again.
 */
export function AccountsPeriodForm({ action, month, from, to, maxMonths, error }: { action: string; month: string; from: string; to: string; maxMonths: number; error?: string }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form method="get" action={action} className="space-y-3" aria-labelledby="accounts-month-heading">
        <h3 id="accounts-month-heading" className="text-sm font-semibold">
          One month
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="accounts-month">Month</Label>
            <Input id="accounts-month" name="month" type="month" required defaultValue={month} className="w-48" />
          </div>
          <Button type="submit" variant="outline">
            <CalendarRange aria-hidden="true" />
            Show month
          </Button>
        </div>
      </form>
      <form method="get" action={action} className="space-y-3" aria-labelledby="accounts-range-heading">
        <h3 id="accounts-range-heading" className="text-sm font-semibold">
          Date range (at most {maxMonths} months)
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="accounts-from">From</Label>
            <Input id="accounts-from" name="from" type="date" required defaultValue={from} className="w-44" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="accounts-to">To</Label>
            <Input
              id="accounts-to"
              name="to"
              type="date"
              required
              defaultValue={to}
              className="w-44"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "accounts-range-error" : undefined}
            />
          </div>
          <Button type="submit" variant="outline">
            <CalendarRange aria-hidden="true" />
            Show range
          </Button>
        </div>
        {error ? (
          <p id="accounts-range-error" role="alert" className="text-sm text-danger-strong">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
