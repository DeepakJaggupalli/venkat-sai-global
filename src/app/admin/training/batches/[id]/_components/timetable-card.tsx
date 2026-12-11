import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { Label } from "@/components/ui/label";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { tradeBySlug } from "@/modules/seo-landing/registry";
import { featureOn } from "@/modules/settings/feature-gate";
import { saveBatchTimetableAction } from "@/modules/training/batch-days-actions";
import { classDaysLabel, classDaysOf, classTimeText, ISO_WEEKDAYS, weekdayName } from "@/modules/training/timetable";
import type { BatchRow } from "@/modules/training/types";

import { StaffForm } from "../../../../pipeline/_shared/staff-form";
import { timetableFields } from "./timetable-fields";

/** The seven class-day boxes as one labelled group (names day1 = Monday ... day7 = Sunday, as batchTimetableSchema reads them). */
function ClassDaysFieldset({ batch }: { batch: BatchRow }) {
  const days = classDaysOf(batch);
  return (
    <fieldset className="rounded-lg border border-border p-3" aria-describedby="class-days-hint">
      <legend className="px-1 text-sm font-medium">Class days</legend>
      <p id="class-days-hint" className="mb-2 text-xs text-muted-foreground">
        Leave all unticked if the batch has no fixed days.
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ISO_WEEKDAYS.map((d) => (
          <div key={d} className="flex items-center gap-2.5">
            <input id={`class-day-${d}`} type="checkbox" name={`day${d}`} value="true" defaultChecked={days.includes(d)} className="size-4 accent-teal" />
            <Label htmlFor={`class-day-${d}`} className="font-normal">
              {weekdayName(d, "en-GB", "long")}
            </Label>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Trade and timetable of a batch (switch training.batch_attendance): what the register, the attendance sheet,
 * certificates of attendance and the People Portal use. Venkat Sai batches can be edited with training.manage.
 */
export async function TimetableCard({ staff, batch }: { staff: StaffContext; batch: BatchRow }) {
  if (!(await featureOn("training.batch_attendance"))) return null;
  const editable = batch.organizationId === null && staffCan(staff, "training.manage") && batch.status !== "cancelled" && batch.status !== "completed";
  const days = classDaysLabel(batch.classDays, "en-GB", "long");
  return (
    <SectionCard title="Trade and timetable" description={editable ? "Class days drive the daily register, the attendance sheet and the missed-attendance reminder." : undefined}>
      <div className="space-y-4" data-testid="batch-timetable">
        <KeyValueList
          emptyText="Not set"
          items={[
            { key: "trade", label: "Trade", value: batch.trade },
            { key: "practice", label: "Practice tests", value: batch.tradeSlug ? (tradeBySlug(batch.tradeSlug)?.name ?? batch.tradeSlug) : null },
            { key: "days", label: "Class days", value: days || "No fixed days" },
            { key: "time", label: "Class time", value: classTimeText(batch.classStartTime, batch.classEndTime) || null },
          ]}
        />
        {editable ? (
          <div className="border-t border-border pt-4">
            <StaffForm action={saveBatchTimetableAction} hidden={{ batchId: batch.id }} fields={timetableFields(batch)} columns={2} submitLabel="Save trade and timetable" testId="timetable-form">
              <ClassDaysFieldset batch={batch} />
            </StaffForm>
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
