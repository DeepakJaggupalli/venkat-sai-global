import { Download, FileSpreadsheet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ACCOUNTS_SHEET_LABELS, type AccountsSheet } from "@/modules/accounts-export/rules";

export type AccountsSheetChoice = { sheet: AccountsSheet; entries: number; note: string | null };

/**
 * Download form (a plain GET form: the browser saves the file and the page stays). One tick per sheet the viewer may
 * have, ticked by default; none ticked downloads every sheet. The route checks the permission, the switches and the
 * period again.
 */
export function AccountsDownloadForm({
  action,
  period,
  choices,
  tally,
}: {
  action: string;
  period: { month: string } | { from: string; to: string };
  choices: readonly AccountsSheetChoice[];
  tally: boolean;
}) {
  return (
    <form method="get" action={action} className="space-y-4">
      {"month" in period ? (
        <input type="hidden" name="month" value={period.month} />
      ) : (
        <>
          <input type="hidden" name="from" value={period.from} />
          <input type="hidden" name="to" value={period.to} />
        </>
      )}
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Sheets in the file</legend>
        {choices.map((choice) => {
          const id = `accounts-sheet-${choice.sheet}`;
          const noteId = `${id}-note`;
          return (
            <div key={choice.sheet} className="space-y-0.5">
              <label htmlFor={id} className="flex cursor-pointer items-center gap-3 text-sm">
                <input id={id} type="checkbox" name="sheets" value={choice.sheet} defaultChecked aria-describedby={noteId} className="size-5 shrink-0 accent-[var(--brand-navy)]" />
                <span>
                  {ACCOUNTS_SHEET_LABELS[choice.sheet]} <span className="text-muted-foreground">({choice.entries.toLocaleString("en-IN")} entries)</span>
                </span>
              </label>
              <p id={noteId} className="pl-8 text-xs text-muted-foreground">
                {choice.note ?? "Included in full."}
              </p>
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">The Excel file always ends with a &ldquo;Totals per currency&rdquo; sheet for the sheets ticked. Nothing ticked means every sheet.</p>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="format" value="xlsx">
          <Download aria-hidden="true" />
          Download Excel
        </Button>
        {tally ? (
          <Button type="submit" name="format" value="csv" variant="outline">
            <FileSpreadsheet aria-hidden="true" />
            Download Tally CSV
          </Button>
        ) : null}
      </div>
    </form>
  );
}
