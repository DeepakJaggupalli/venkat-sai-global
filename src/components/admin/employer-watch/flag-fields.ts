import type { AdminFieldSpec } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import type { EmployerWatchReason } from "@/db/schema/employer-watch";
import { WATCH_LEVEL_LABELS, WATCH_LEVELS, WATCH_REASON_LABELS, WATCH_REASONS } from "@/modules/employer-watch/constants";
import { canFlagLevel } from "@/modules/employer-watch/rules";

/**
 * Fields of the "Add to watch list" form (employer card dialog and /admin/employer-watch/new). Do not send is offered
 * only to staff who may add it (orgs.manage); the service checks again.
 */
export function flagFields(opts: {
  permissions: ReadonlySet<string>;
  /** The employer picker (the /new page); the card passes the organisation as a hidden field instead. */
  employers?: { options: SelectOption[]; defaultValue?: string };
  reason?: EmployerWatchReason;
}): AdminFieldSpec[] {
  const levels = WATCH_LEVELS.filter((l) => canFlagLevel(opts.permissions, l));
  const fields: AdminFieldSpec[] = [];
  if (opts.employers) {
    fields.push({ name: "organizationId", label: "Employer", kind: "search-select", required: true, options: opts.employers.options, defaultValue: opts.employers.defaultValue, placeholder: "Search employers" });
  }
  fields.push(
    {
      name: "level",
      label: "Level",
      kind: "select",
      required: true,
      options: levels.map((l) => ({ value: l, label: WATCH_LEVEL_LABELS[l] })),
      defaultValue: "watch",
      hint: levels.length > 1 ? "Watch shows a warning to staff. Do not send also blocks the steps that move workers forward." : "Watch shows a warning to staff. Someone who can manage employers can raise it to Do not send.",
    },
    { name: "reason", label: "Reason", kind: "select", required: true, options: WATCH_REASONS.map((r) => ({ value: r, label: WATCH_REASON_LABELS[r] })), defaultValue: opts.reason, placeholder: "Choose a reason" },
    {
      name: "details",
      label: "What happened",
      kind: "textarea",
      required: true,
      rows: 4,
      hint: "Facts only: what happened, when, who told us. Employers, partners and workers never see this.",
    },
  );
  return fields;
}
