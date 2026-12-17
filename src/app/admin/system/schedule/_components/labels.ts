import type { Tone } from "@/components/shared/tones";
import type { LastRunStatus } from "@/modules/background-tasks/queries";

/** Labels shared by the Scheduled tasks page and its history. */

export const RUN_STATUS_LABEL: Record<LastRunStatus, string> = {
  succeeded: "Succeeded",
  failed: "Failed, will retry",
  dead: "Failed",
  queued: "Waiting",
  running: "Running",
};

export const RUN_STATUS_TONE: Record<LastRunStatus, Tone> = {
  succeeded: "success",
  failed: "warning",
  dead: "danger",
  queued: "info",
  running: "brand",
};

export function everyLabel(minutes: number): string {
  if (minutes % 1440 === 0) return minutes === 1440 ? "Every day" : `Every ${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? "Every hour" : `Every ${minutes / 60} hours`;
  return `Every ${minutes} minutes`;
}

export function durationLabel(ms: number | null): string {
  if (ms === null) return "";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
  // Round once, so 59.6 s shows "1 min 0 s" (not "60 s") and 119.6 s shows "2 min 0 s" (not "1 min 60 s").
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
