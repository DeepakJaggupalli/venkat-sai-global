/**
 * English labels and tones for the help-request queue (client-safe): admin pages, staff notifications and the
 * business inbox copy. Worker-facing text lives in the worker-help i18n namespace instead.
 */
import type { Tone } from "@/components/shared/tones";
import type { HelpRequestEventAction, HelpRequestKind, HelpRequestOutcome, HelpRequestSource, HelpRequestStatus } from "@/db/schema/help-requests";

export const HELP_KIND_LABELS: Record<HelpRequestKind, string> = {
  unsafe: "Not safe",
  salary: "Salary not paid",
  passport: "Passport taken",
  health: "Sick or injured",
  conditions: "Work, food or stay not as promised",
  other: "Something else",
  lost_contact: "Family cannot reach them",
};

export const HELP_KIND_TONE: Record<HelpRequestKind, Tone> = {
  unsafe: "danger",
  health: "danger",
  lost_contact: "danger",
  passport: "warning",
  salary: "warning",
  conditions: "warning",
  other: "neutral",
};

export const HELP_STATUS_LABELS: Record<HelpRequestStatus, string> = {
  open: "Waiting",
  in_progress: "In progress",
  resolved: "Resolved",
};

export const HELP_STATUS_TONE: Record<HelpRequestStatus, Tone> = {
  open: "danger",
  in_progress: "info",
  resolved: "success",
};

export const HELP_OUTCOME_LABELS: Record<HelpRequestOutcome, string> = {
  helped: "Helped",
  referred: "Referred to the embassy or authorities",
  no_contact: "Could not reach the worker",
  not_needed: "No help needed",
};

export const HELP_SOURCE_LABELS: Record<HelpRequestSource, string> = {
  checkin_link: "Check-in link",
  talent_portal: "People Portal",
  family: "Family page",
};

export const HELP_EVENT_LABELS: Record<HelpRequestEventAction, string> = {
  created: "Request sent",
  worker_update: "Worker pressed again",
  family_report: "Family reported they cannot reach the worker",
  assigned: "Assigned",
  note: "Note",
  reminded: "Reminder sent to the team",
  resolved: "Resolved",
};
