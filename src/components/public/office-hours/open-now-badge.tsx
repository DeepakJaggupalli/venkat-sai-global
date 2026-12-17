import { CircleCheck, CircleX, Clock } from "lucide-react";

import { cn } from "@/lib/utils";
import { officeStatusText, type OfficeStatus } from "@/modules/office-hours/rules";

const STYLES = {
  open: { icon: CircleCheck, box: "border-success/40 bg-success-soft text-success-strong" },
  closing_soon: { icon: Clock, box: "border-warning/50 bg-warning-soft text-warning-strong" },
  closed: { icon: CircleX, box: "border-border bg-white text-foreground" },
} as const;

/** "India time" for the usual office zone, else the zone name, so visitors abroad know whose clock it is. */
export function officeZoneLabel(zone: string): string {
  return zone === "Asia/Kolkata" ? "India time" : `${zone.replace(/_/g, " ")} time`;
}

/**
 * Open now / Closes soon / Closed now on the contact page (site.open_now), worked out on the server from the office
 * hours and holidays in the office time zone. Text and icon, never colour only. English like the rest of /contact.
 */
export function OpenNowBadge({ status, zone, className }: { status: OfficeStatus; zone: string; className?: string }) {
  if (status.state === "not_set") return null;
  const style = STYLES[status.state];
  return (
    <p
      className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold", style.box, className)}
      data-testid="open-now-badge"
      data-state={status.state}
    >
      <style.icon aria-hidden="true" className="size-4 shrink-0" />
      <span>
        {officeStatusText(status)}
        <span className="font-normal"> ({officeZoneLabel(zone)})</span>
      </span>
    </p>
  );
}
