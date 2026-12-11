import "server-only";

import type { StaffFieldSpec } from "@/app/admin/pipeline/_shared/staff-form";
import { TRADES } from "@/modules/seo-landing/registry";
import type { BatchRow } from "@/modules/training/types";

/**
 * Trade and timetable card fields (server-only: the trade list comes from the public trade pages' content). The class
 * days are a separate fieldset (timetable-card.tsx), so the seven checkboxes are read as one labelled group.
 */
export function timetableFields(batch: BatchRow): StaffFieldSpec[] {
  return [
    { name: "trade", label: "Trade", optional: true, defaultValue: batch.trade, maxLength: 80, placeholder: "e.g. Pipe welder 6G", hint: "Printed on attendance sheets and certificates, and used for the final trade test.", wide: true },
    {
      name: "tradeSlug",
      label: "Practice tests for trainees",
      kind: "select",
      optional: true,
      allowClear: true,
      options: TRADES.map((t) => ({ value: t.slug, label: t.name })),
      defaultValue: batch.tradeSlug,
      hint: "Trainees see the free practice test of this trade in the People Portal.",
      wide: true,
    },
    { name: "classStartTime", label: "Class starts", kind: "time", optional: true, defaultValue: batch.classStartTime },
    { name: "classEndTime", label: "Class ends", kind: "time", optional: true, defaultValue: batch.classEndTime },
  ];
}
