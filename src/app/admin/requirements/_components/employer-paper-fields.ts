import type { AdminFieldSpec } from "@/components/admin/action-form";
import { ATTESTATION_LABELS, ATTESTATION_VALUES, EMPLOYER_PAPER_KIND_LABELS, EMPLOYER_PAPER_KIND_VALUES } from "@/modules/employer-papers/constants";
import type { EmployerPaperView } from "@/modules/employer-papers/queries";

const kindOptions = EMPLOYER_PAPER_KIND_VALUES.map((value) => ({ value, label: EMPLOYER_PAPER_KIND_LABELS[value] }));
const attestationOptions = ATTESTATION_VALUES.map((value) => ({ value, label: ATTESTATION_LABELS[value] }));

/** The add and edit forms of an employer paper (prefilled when editing). The file control is added by the card. */
export function paperFields(paper?: EmployerPaperView): AdminFieldSpec[] {
  return [
    { name: "kind", label: "Type", kind: "select", required: true, options: kindOptions, defaultValue: paper?.kind ?? null, placeholder: "Choose the type" },
    { name: "title", label: "Name", optional: true, hint: "Required for Other paper, e.g. Visa quota approval. Optional for the others, e.g. Contract for TIG welders on an Employment contract", defaultValue: paper?.title ?? null },
    { name: "referenceNumber", label: "Reference number", optional: true, defaultValue: paper?.referenceNumber ?? null },
    { name: "issuedOn", label: "Issued on", kind: "date", optional: true, defaultValue: paper?.issuedOn ?? null },
    { name: "expiresOn", label: "Expires on", kind: "date", optional: true, hint: "Leave empty if the paper has no expiry date", defaultValue: paper?.expiresOn ?? null },
    { name: "attestationStatus", label: "Attestation", kind: "select", required: true, options: attestationOptions, defaultValue: paper?.attestationStatus ?? "pending" },
    { name: "attestedOn", label: "Attested on", kind: "date", optional: true, defaultValue: paper?.attestedOn ?? null },
    { name: "notes", label: "Notes", kind: "textarea", optional: true, hint: "Staff only. Never shown to the employer.", defaultValue: paper?.notes ?? null },
  ];
}
