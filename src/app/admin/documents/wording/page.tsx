import type { Metadata } from "next";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { defaultDocumentContent, DOCUMENT_KIND_LABELS, DOCUMENTS_ADMIN_PATH, isCertificateKind, ISSUED_DOCUMENT_KINDS, type DocumentFacts, type IssuedDocumentKind } from "@/modules/documents/content";
import { getDocumentSignatory, getDocumentTemplates } from "@/modules/documents/service";
import { DEFAULT_TEMPLATES, TEMPLATE_PLACEHOLDERS } from "@/modules/documents/templates";
import { requireStaff } from "@/modules/identity/authz";

import { resetDocumentWordingAction, saveDocumentWordingAction } from "../actions";

export const metadata: Metadata = { title: "Wording · Certificates and letters" };

/** Example people for the preview under each form (never saved anywhere). */
const INTERN: DocumentFacts = { holderName: "Ravi Kumar", programme: "Welding inspection internship", role: "QC intern", online: true, startDate: "2026-06-01", endDate: "2026-07-26", durationWeeks: 8 };
const EXAMPLES: Record<IssuedDocumentKind, DocumentFacts> = {
  course_certificate: { holderName: "Ravi Kumar", programme: "6G pipe welding", durationHours: 40, startDate: "2026-11-02", endDate: "2026-11-27" },
  internship_offer_letter: { ...INTERN, stipendSentence: "This is an unpaid internship." },
  internship_certificate: INTERN,
  recommendation_letter: { ...INTERN, completedTasks: ["Read radiographs", "UT basics"] },
  experience_certificate: { holderName: "Ramesh Babu", programme: "Pipe welder (6G)", startDate: "2022-03-01", endDate: "2025-09-30", workDone: "SMAW pipe welding", passportNumber: "N1234567" },
  trade_test_certificate: { holderName: "Suresh K", programme: "Pipe welder", role: "SMAW, 6G", assessedOn: "2026-11-20", centre: "Autonagar, Visakhapatnam" },
  selection_letter: { holderName: "Imran Shaik", programme: "Pipe fitter", employer: "A Gulf contracting company", country: "Saudi Arabia", interviewDate: "2026-12-10" },
  attendance_certificate: { holderName: "Ravi Kumar", programme: "6G pipe welding", role: "Pipe welder", startDate: "2026-11-02", endDate: "2026-11-27", attendance: "18 of 20 class days (90%)" },
};

/**
 * /admin/documents/wording: the heading and text each kind of certificate or letter starts from. New documents use the
 * saved wording; every document can still be edited before approval; documents already made never change.
 */
export default async function DocumentWordingPage() {
  await requireStaff("training.certificates");
  const [templates, signatory] = await Promise.all([getDocumentTemplates(), getDocumentSignatory()]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <FeatureOffNotice feature="documents.enabled" />
      <PageHeader
        title="Wording of certificates and letters"
        description="The heading and text each new certificate or letter starts from. You can still change any document before approving it. Documents already made keep their wording."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Certificates and letters", href: DOCUMENTS_ADMIN_PATH }, { label: "Wording" }]}
      />

      <SectionCard title="How to write it" description="Type the words as you want them printed. Details about each person are filled in from these placeholders.">
        <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2" data-testid="placeholder-list">
          {TEMPLATE_PLACEHOLDERS.map((p) => (
            <li key={p.key}>
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-navy">{`{${p.key}}`}</code> <span className="text-muted-foreground">{p.label}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 space-y-2 text-sm">
          <p>
            <strong>Square brackets:</strong> words inside [ ] are left out when a detail inside them is empty. For example <code className="font-mono text-xs">[ as {"{role}"}]</code> prints “as QC intern” only when there is a role.
          </p>
          <p>
            <strong>Certificates</strong> (course, internship, trade test and attendance) print “This is to certify that” and the name in large letters above the text, so their text starts after the name.
          </p>
          <p>Leave an empty line between paragraphs.</p>
        </div>
      </SectionCard>

      {ISSUED_DOCUMENT_KINDS.map((kind) => {
        const saved = templates[kind];
        const standard = defaultDocumentContent(kind, EXAMPLES[kind], signatory);
        const example = defaultDocumentContent(kind, EXAMPLES[kind], signatory, templates);
        return (
          <SectionCard
            key={kind}
            title={
              <span className="flex flex-wrap items-center gap-2">
                {DOCUMENT_KIND_LABELS[kind]}
                {saved ? <StatusBadge tone="info">Your wording</StatusBadge> : <StatusBadge tone="neutral">Standard wording</StatusBadge>}
              </span>
            }
          >
            <div data-testid={`wording-${kind}`} className="space-y-4">
              <ActionForm
                action={saveDocumentWordingAction}
                hidden={{ kind }}
                submitLabel="Save wording"
                fields={[
                  { name: "title", label: "Heading", defaultValue: saved?.title ?? standard.title },
                  { name: "body", label: "Text", kind: "textarea", rows: isCertificateKind(kind) && kind !== "internship_certificate" ? 4 : 10, defaultValue: saved?.body ?? DEFAULT_TEMPLATES[kind] },
                ]}
              />
              {saved ? (
                <ActionButton action={resetDocumentWordingAction.bind(null, { kind })} confirm={{ title: `Go back to the standard wording for ${DOCUMENT_KIND_LABELS[kind].toLowerCase()}?`, confirmLabel: "Use standard wording" }}>
                  Use the standard wording again
                </ActionButton>
              ) : null}
              <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-4 text-sm">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Example with saved wording</p>
                <p className="mt-2 font-semibold text-navy">{example.title}</p>
                <p className="mt-2 whitespace-pre-line text-foreground/90">{isCertificateKind(kind) ? `This is to certify that ${example.holderName} ${example.body}` : example.body}</p>
              </div>
            </div>
          </SectionCard>
        );
      })}
    </div>
  );
}
