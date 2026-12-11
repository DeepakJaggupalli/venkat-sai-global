/**
 * The code of conduct every member of a sourcing partner (recruitment partner) accepts before submitting candidates
 * (client-safe). English only: the Partner Portal is English. Changing a word is a legal change: raise `version`
 * ("YYYY.N"), and every member accepts the new text before their next submission. The SHA-256 of `conductText()` is
 * stored with each acceptance as evidence of the exact text shown.
 */
export const PARTNER_CONDUCT = {
  version: "2026.1",
  title: "Code of conduct for Venkat Sai Global sourcing partners",
  intro: "You find candidates for Venkat Sai Global jobs. Candidates trust you because of our name. When you meet a candidate or their family, you follow these rules.",
  points: [
    "Never ask for or accept money, gifts or favours from a candidate or their family: not for a job, a submission, an interview, a trade test, a visa, a medical, a ticket or any other step. Venkat Sai Global pays your agreed commission. Candidates never pay you or us for a job.",
    "Never keep a candidate's passport or original documents. Look at them, or take a copy with the candidate's agreement, and hand them back at once.",
    "Share only the Venkat Sai Global openings assigned to you, as we publish them. Never promise a job, a visa, a salary or a travel date: the employer and Venkat Sai Global make every selection.",
    "Submit a candidate only with their informed consent, and only with details that are true.",
    "Tell candidates that they can check our partners and staff on the Verify our staff page of our website, that they can report there anyone who asks them for money, and give them our office numbers.",
    "Never make a training course or a course fee a condition of a job.",
  ],
  closing: "If you break this code, Venkat Sai Global may pause your assignments and end the partnership.",
} as const;

export type PartnerConduct = typeof PARTNER_CONDUCT;

/** Canonical plain text of the code (what is hashed and stored as evidence): title, version, intro, numbered points, closing. */
export function conductText(conduct: { version: string; title: string; intro: string; points: readonly string[]; closing: string } = PARTNER_CONDUCT): string {
  return [`${conduct.title}`, `Version ${conduct.version}`, "", conduct.intro, "", ...conduct.points.map((p, i) => `${i + 1}. ${p}`), "", conduct.closing].join("\n");
}
