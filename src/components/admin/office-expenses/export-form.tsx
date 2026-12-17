import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Excel download for a date range (a plain GET form: the browser saves the file and the page stays). The route
 * validates the days again, swaps a reversed range and defaults to the current month.
 */
export function OfficeExpenseExportForm({ action, from, to }: { action: string; from: string; to: string }) {
  return (
    <form method="get" action={action} className="space-y-4">
      <p className="text-sm text-muted-foreground">Sheet 1 lists the entries between the two days. Sheet 2 has the monthly totals per currency for those months.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="office-expense-export-from">From</Label>
          <Input id="office-expense-export-from" name="from" type="date" required defaultValue={from} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="office-expense-export-to">To</Label>
          <Input id="office-expense-export-to" name="to" type="date" required defaultValue={to} />
        </div>
      </div>
      <Button type="submit">
        <Download aria-hidden="true" />
        Download Excel
      </Button>
    </form>
  );
}
