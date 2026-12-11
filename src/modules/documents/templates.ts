/**
 * Client-safe: the wording of each certificate and letter kind, editable by the owner (Certificates and letters,
 * Wording). A template is plain text with {placeholders}; words in [square brackets] are left out when a placeholder
 * inside them is empty, e.g. "[ as {role}]". New documents start from the saved wording; every document can still be
 * edited before approval, and documents already made never change.
 */
import type { IssuedDocumentKind } from "@/db/schema/issued-documents";

export type DocumentTemplate = { title?: string; body?: string };
export type DocumentTemplates = Partial<Record<IssuedDocumentKind, DocumentTemplate>>;

/** Every placeholder, with what it prints. */
export const TEMPLATE_PLACEHOLDERS = [
  { key: "name", label: "Full name" },
  { key: "first_name", label: "First name" },
  { key: "programme", label: "Course, internship, job or trade" },
  { key: "programme_type", label: "course or internship programme (letters of recommendation)" },
  { key: "role", label: "Role, or the test details on trade test certificates" },
  { key: "organisation", label: "Your organisation's name" },
  { key: "online", label: "The word online, for online courses and internships" },
  { key: "dates", label: "Dates, e.g. from 1 June 2026 to 30 June 2026" },
  { key: "duration", label: "Duration, e.g. 8 weeks or 40 hours" },
  { key: "result", label: "Result or grade" },
  { key: "stipend", label: "Stipend sentence (offer letters)" },
  { key: "performance", label: "How the person did: your note, or the accepted tasks (letters of recommendation)" },
  { key: "work_done", label: "Work done (experience certificates)" },
  { key: "passport_number", label: "Passport number (experience certificates)" },
  { key: "worked", label: "worked, or has been working while still with you (experience certificates)" },
  { key: "test_date", label: "Test date (trade test certificates)" },
  { key: "centre", label: "Test centre (trade test certificates)" },
  { key: "employer", label: "Employer (selection letters)" },
  { key: "country", label: "Country of the job (selection letters)" },
  { key: "interview_date", label: "Interview date (selection letters)" },
  { key: "attendance", label: "Attendance, e.g. 18 of 20 class days (90%) (certificates of attendance)" },
] as const;

export type TemplateKey = (typeof TEMPLATE_PLACEHOLDERS)[number]["key"];
export type TemplateValues = Record<TemplateKey, string>;

const KNOWN = new Set<string>(TEMPLATE_PLACEHOLDERS.map((p) => p.key));
const PLACEHOLDER = /\{([a-z_]+)\}/g;

/** Trade test certificates always say this (Venkat Sai tests are not externally accredited). */
export const TRADE_TEST_DISCLAIMER = "This records a Venkat Sai practical test result; it is not an externally accredited qualification.";

/** Certificates of attendance always carry this line, printed from code so edited wording can never drop it. */
export const ATTENDANCE_DISCLAIMER = "This certificate records attendance only. It is not a trade test result, a licence or an accredited qualification.";

/** The standard wording written as templates: the starting point in the editor. Certificates continue after the name. */
export const DEFAULT_TEMPLATES: Record<IssuedDocumentKind, string> = {
  course_certificate: "has successfully completed the[ {online}] course “{programme}”[ ({duration})] conducted by {organisation}[ {dates}].",
  internship_certificate:
    "has successfully completed the[ {online}] internship programme “{programme}”[ as {role}] with {organisation}[ {dates}][ ({duration})]. During the internship, {first_name} showed sincerity, discipline and a willingness to learn. We wish {first_name} every success in the future.",
  internship_offer_letter: [
    "Dear {name},",
    "We are pleased to offer you a place in our[ {online}] internship programme “{programme}”[ as {role}] with {organisation}. The internship will run[ {dates}][ ({duration})].",
    "[{stipend}]",
    "During the internship you will work on real tasks with our team and learn on the job. When you complete the internship successfully you will receive an internship certificate.",
    "Please confirm that you accept this offer by replying to this letter or by messaging us on WhatsApp. We look forward to working with you.",
  ].join("\n\n"),
  recommendation_letter: [
    "To whom it may concern,",
    "It is a pleasure to recommend {name}, who completed the[ {online}] {programme_type} “{programme}”[ as {role}] with {organisation}[ {dates}][ with the result: {result}].",
    "{performance}",
    "I recommend {first_name} for further studies and for employment, and wish {first_name} every success.",
    "Please contact us if you need any more information.",
  ].join("\n\n"),
  experience_certificate: [
    "To whom it may concern,",
    "This is to certify that {name}[ (passport number {passport_number})] {worked} with {organisation} as {programme}[ {dates}].",
    "[During this period {first_name} worked on {work_done}.]",
    "{first_name}'s work and conduct were found good. We wish {first_name} every success in the future.",
    "This certificate is issued on request for whatever purpose it may serve.",
  ].join("\n\n"),
  trade_test_certificate: `has passed the practical trade test for {programme}[ ({role})] conducted by {organisation}[ on {test_date}][ at {centre}]. ${TRADE_TEST_DISCLAIMER}`,
  selection_letter: [
    "Dear {name},",
    "We are pleased to tell you that you were selected at the interview[ on {interview_date}][ for the position of {programme}][ with {employer}][ in {country}].",
    "The next steps are the employer's offer letter, the medical test, the visa and, if your passport is ECR, emigration clearance. We will contact you on WhatsApp at each step. Please keep your passport and certificates ready.",
    "This letter confirms that you were selected at the interview. It is not a job offer, a visa or an employment contract; the terms of the job are in the employer's offer letter.",
    "Venkat Sai never charges candidates a placement fee.",
  ].join("\n\n"),
  attendance_certificate: "attended the[ {online}] training “{programme}”[ for the trade of {role}] conducted by {organisation}[ {dates}][, attending {attendance}].",
};

/** Fills a template: optional [parts] first, then placeholders, then tidies spaces and empty paragraphs. */
export function fillTemplate(template: string, values: Partial<Record<string, string | null | undefined>>): string {
  const value = (key: string) => (values[key] ?? "").trim();
  const withOptional = template.replace(/\[([^[\]]*)\]/g, (_, inner: string) => {
    const keys = [...inner.matchAll(PLACEHOLDER)].map((m) => m[1]);
    return keys.some((k) => !value(k)) ? "" : inner;
  });
  return withOptional
    .replace(PLACEHOLDER, (_, key: string) => value(key))
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((l) => l.replace(/[ \t]{2,}/g, " ").replace(/\(\s*\)/g, "").replace(/[ \t]+([,.;:!?)])/g, "$1").trim())
        .join("\n")
        .trim(),
    )
    .filter(Boolean)
    .join("\n\n");
}

/** Problems with a template the owner typed (unknown placeholders, unclosed brackets); [] when it is fine. */
export function templateProblems(template: string): string[] {
  const problems: string[] = [];
  const unknown = [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]).filter((k) => !KNOWN.has(k)))];
  if (unknown.length) problems.push(`Unknown ${unknown.length === 1 ? "placeholder" : "placeholders"}: ${unknown.map((k) => `{${k}}`).join(", ")}. Use only the ones in the list.`);
  if (/[{}]/.test(template.replace(PLACEHOLDER, ""))) problems.push("Placeholders are small letters inside curly brackets, like {name} or {first_name}.");
  let depth = 0;
  for (const ch of template) {
    if (ch === "[") depth++;
    if (ch === "]") depth--;
    if (depth < 0 || depth > 1) break;
  }
  if (depth !== 0) problems.push("Square brackets [ ] must come in pairs and must not be inside each other.");
  return problems;
}

/** Keeps only known kinds and text fields from the stored setting. */
export function parseTemplates(value: unknown, kinds: readonly IssuedDocumentKind[]): DocumentTemplates {
  if (!value || typeof value !== "object") return {};
  const out: DocumentTemplates = {};
  for (const kind of kinds) {
    const t = (value as Record<string, unknown>)[kind];
    if (!t || typeof t !== "object") continue;
    const title = typeof (t as DocumentTemplate).title === "string" ? (t as DocumentTemplate).title!.trim() : "";
    const body = typeof (t as DocumentTemplate).body === "string" ? (t as DocumentTemplate).body!.trim() : "";
    if (title || body) out[kind] = { ...(title ? { title } : {}), ...(body ? { body } : {}) };
  }
  return out;
}
