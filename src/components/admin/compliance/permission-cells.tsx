import { FileLink } from "@/components/files";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { EMIGRATE_STATUS_LABELS } from "@/modules/compliance/labels";
import type { EmigratePermissionView } from "@/modules/compliance/queries";
import { validityBadge } from "@/modules/compliance/rules";

/** Cells shared by the requirement card and the permissions list. */

export function PermissionReference({ p }: { p: EmigratePermissionView }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <p className="font-medium break-words text-foreground">Demand {p.demandReference}</p>
      <p className="text-sm text-muted-foreground">{p.permissionNumber ? `Permission ${p.permissionNumber}` : "No permission number yet"}</p>
      {p.paperLabel ? <p className="text-xs text-muted-foreground">Linked to: {p.paperLabel}</p> : null}
      {p.notes ? <p className="text-xs break-words whitespace-pre-line text-muted-foreground">{p.notes}</p> : null}
    </div>
  );
}

export function PermissionStatus({ p }: { p: EmigratePermissionView }) {
  const validity = validityBadge(p.validity);
  return (
    <span className="flex flex-wrap gap-1.5">
      <StatusBadge size="sm" tone={p.status === "approved" ? "success" : p.status === "applied" ? "info" : "neutral"} srPrefix="Status:">
        {EMIGRATE_STATUS_LABELS[p.status]}
      </StatusBadge>
      {p.status === "approved" ? (
        <StatusBadge size="sm" tone={validity.tone} srPrefix="Validity:">
          {validity.label}
        </StatusBadge>
      ) : null}
    </span>
  );
}

export function PermissionDates({ p }: { p: EmigratePermissionView }) {
  const rows = [
    { key: "applied", label: "Applied", value: p.appliedOn },
    { key: "approved", label: "Approved", value: p.approvedOn },
    { key: "valid", label: "Valid until", value: p.validUntil },
  ].filter((r) => r.value);
  if (!rows.length) return <span className="text-sm text-muted-foreground">No dates recorded</span>;
  return (
    <span className="flex flex-col text-sm">
      {rows.map((r) => (
        <span key={r.key}>
          {r.label} <DateText value={r.value!} dateOnly />
        </span>
      ))}
    </span>
  );
}

export function PermissionScan({ p }: { p: EmigratePermissionView }) {
  if (!p.file) return <span className="text-sm text-muted-foreground">No scan</span>;
  return (
    <FileLink file={p.file} showMeta={false}>
      Scan<span className="sr-only"> of demand {p.demandReference}</span>
    </FileLink>
  );
}
