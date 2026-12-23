/**
 * Translated labels for the care check-in form (client-safe). The server builds them from the `checkin` catalogue
 * (shared words, contract question, errors) and the `worker-care` catalogue (care questions, salary link) in
 * src/modules/checkins/i18n.ts and passes plain strings to the client form.
 */
import type { CheckinFormLabels } from "@/components/checkins/labels";
import type { CheckinQuestion } from "@/modules/checkins/labels";

export type CareFormLabels = Omit<CheckinFormLabels, "questions"> & {
  questions: Record<CheckinQuestion, string>;
  /** "Only the Venkat Sai team sees your answers..." */
  privacy: string;
  salary: { text: string; button: string };
  /** After a "no": the link to the help contacts on the same page. */
  contactsLink: string;
};

/** What the check-in action returns (classic and care). */
export type CheckinAnswerResult = { needsHelp: boolean; contractProblem: boolean; contractSaved: boolean };

/** The id of the help contacts block on the check-in page (the form's thank-you screen links to it). */
export const CARE_CONTACTS_ID = "care-help-contacts";
