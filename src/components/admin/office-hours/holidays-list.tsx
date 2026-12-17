import { Pencil, Trash2 } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { Button } from "@/components/ui/button";
import type { OfficeHolidayRow } from "@/db/schema/office-hours";
import { deleteHolidayAction } from "@/modules/office-hours/actions";
import { formatDayMonth, formatOfficeTime, WEEKDAY_LABELS, weekdayOf } from "@/modules/office-hours/rules";

import { HolidayForm } from "./holiday-form";

export function holidayKindText(row: Pick<OfficeHolidayRow, "kind" | "opensAt" | "closesAt">): string {
  return row.kind === "closed" || !row.opensAt || !row.closesAt ? "Closed all day" : `Open ${formatOfficeTime(row.opensAt)} to ${formatOfficeTime(row.closesAt)}`;
}

/** Closed days and special hours, one row per date; edit and delete for settings.manage. */
export function HolidaysList({ rows, canManage, testId }: { rows: readonly OfficeHolidayRow[]; canManage: boolean; testId: string }) {
  return (
    <ul className="divide-y" data-testid={testId}>
      {rows.map((row) => {
        const when = `${WEEKDAY_LABELS[weekdayOf(row.day)]} ${formatDayMonth(row.day)} ${row.day.slice(0, 4)}`;
        return (
          <li key={row.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium break-words text-foreground">
                {when}: {row.name}
              </p>
              <p className="text-xs text-muted-foreground">{holidayKindText(row)}</p>
              {row.note ? <p className="text-xs break-words text-muted-foreground">{row.note}</p> : null}
            </div>
            {canManage ? (
              <div className="flex flex-wrap items-center gap-1">
                <ActionDialog
                  title={`Change ${when}`}
                  trigger={
                    <Button variant="outline" size="sm">
                      <Pencil aria-hidden="true" />
                      Edit<span className="sr-only"> {when}</span>
                    </Button>
                  }
                >
                  <HolidayForm holiday={{ id: row.id, day: row.day, name: row.name, kind: row.kind, opensAt: row.opensAt, closesAt: row.closesAt, note: row.note }} />
                </ActionDialog>
                <ActionButton
                  action={deleteHolidayAction.bind(null, { id: row.id })}
                  icon={<Trash2 aria-hidden="true" />}
                  confirm={{ title: `Remove ${when}?`, description: "The contact page goes back to the weekly hours for this date.", confirmLabel: "Remove", destructive: true }}
                >
                  Remove<span className="sr-only"> {when}</span>
                </ActionButton>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
