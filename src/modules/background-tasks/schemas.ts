import { z } from "zod";

/** Pause lengths offered on the Scheduled tasks page: days, or "manual" = until someone resumes it. */
export const PAUSE_LENGTHS = ["1", "3", "7", "14", "30", "manual"] as const;
export type PauseLength = (typeof PAUSE_LENGTHS)[number];

export const PAUSE_LENGTH_LABELS: Record<PauseLength, string> = {
  "1": "1 day",
  "3": "3 days",
  "7": "7 days",
  "14": "14 days",
  "30": "30 days",
  manual: "Until someone resumes it",
};

const taskType = z.string().trim().min(1).max(100);

export const pauseTaskSchema = z.object({ type: taskType, length: z.enum(PAUSE_LENGTHS, { error: "Choose how long to pause" }) });
export const resumeTaskSchema = z.object({ type: taskType });

/** Pause length in days, or null for "until resumed". */
export function pauseDays(length: PauseLength): number | null {
  return length === "manual" ? null : Number(length);
}
