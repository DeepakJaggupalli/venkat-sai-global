/**
 * Emergency case checklists (pure, client-safe). Each kind has its own short list of steps, written as reminders of
 * what to do, never as legal rules: the official links (Indian embassy or consulate, MADAD, eMigrate) are attached
 * by the case page from the reviewed sources, and the insurer's helpline is the one typed from the policy. Step keys
 * are stored in emergency_cases.checklist and emergency_case_updates.step_key (^[a-z][a-z0-9_]{1,40}$), so a key is
 * never renamed once used.
 */
import type { EmergencyCaseKind } from "@/db/schema/worker-welfare";

/** Which official contact a step points to (resolved on the server; never typed here). */
export type ChecklistLink = "embassy" | "madad" | "emigrate" | "insurer";

export type ChecklistStep = { key: string; label: string; link?: ChecklistLink };

const informFamily: ChecklistStep = { key: "inform_family", label: "Tell the family (or the emergency contact) what happened and who in the office is handling it" };
const informEmbassy: ChecklistStep = { key: "inform_embassy", label: "Tell the Indian embassy or consulate in the country", link: "embassy" };
const registerMadad: ChecklistStep = { key: "register_madad", label: "Register the case on MADAD and note the MADAD reference", link: "madad" };
const insurer: ChecklistStep = { key: "insurer_claim", label: "Call the insurer's helpline and ask what the claim needs", link: "insurer" };
const employer: ChecklistStep = { key: "contact_employer", label: "Contact the employer abroad and write down what they said" };
const close: ChecklistStep = { key: "close_case", label: "Agree with the family that the case can be closed" };

export const EMERGENCY_CHECKLISTS: Record<EmergencyCaseKind, readonly ChecklistStep[]> = {
  hospital: [
    employer,
    informFamily,
    { key: "hospital_details", label: "Write down the hospital, the ward and a contact there" },
    insurer,
    { key: "medical_papers", label: "Ask the employer or hospital for the medical papers the insurer needs" },
    informEmbassy,
    { key: "follow_up", label: "Call the worker or the hospital again until the worker is discharged" },
    close,
  ],
  legal: [
    employer,
    informFamily,
    informEmbassy,
    registerMadad,
    { key: "case_details", label: "Write down where the worker is held or which court or police station has the case" },
    { key: "legal_help", label: "Ask the embassy about legal help available to the worker" },
    close,
  ],
  missing: [
    employer,
    { key: "last_contact", label: "Write down when and how the worker was last in contact" },
    informFamily,
    informEmbassy,
    registerMadad,
    { key: "found", label: "Worker found and safe: tell the family" },
    close,
  ],
  death: [
    employer,
    informFamily,
    informEmbassy,
    registerMadad,
    insurer,
    { key: "employer_documents", label: "Ask the employer for the documents (employment papers, dues and salary owed)" },
    { key: "death_certificate", label: "Get the death certificate and the papers needed to send the body (as the embassy advises)" },
    { key: "family_decision", label: "Agree with the family: bring the body to India or local burial or cremation" },
    { key: "flight_arranged", label: "Flight booked and the family told the date, flight and airport" },
    { key: "airport_receiving", label: "Someone receives the body at the airport with the family" },
    close,
  ],
  other: [employer, informFamily, informEmbassy, { key: "follow_up", label: "Follow up until the worker is safe" }, close],
};

export function checklistFor(kind: EmergencyCaseKind): readonly ChecklistStep[] {
  return EMERGENCY_CHECKLISTS[kind];
}

/** The step of a kind with this key, or null (an unknown or foreign key is never accepted). */
export function checklistStep(kind: EmergencyCaseKind, key: string): ChecklistStep | null {
  return EMERGENCY_CHECKLISTS[kind].find((s) => s.key === key) ?? null;
}

/** Steps done of the kind's list (keys of another kind left from a kind change are not counted). */
export function checklistProgress(kind: EmergencyCaseKind, done: Readonly<Record<string, unknown>>): { done: number; total: number } {
  const steps = EMERGENCY_CHECKLISTS[kind];
  return { done: steps.filter((s) => s.key in done).length, total: steps.length };
}
