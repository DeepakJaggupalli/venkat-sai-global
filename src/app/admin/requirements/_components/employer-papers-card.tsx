import { Fragment, type ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { FileUpload } from "@/components/files";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { FileList } from "@/components/shared/file-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";
import { addEmployerPaperAction, deleteEmployerPaperAction, updateEmployerPaperAction } from "@/modules/employer-papers/actions";
import { ATTESTATION_LABELS, ATTESTATION_TONE, EMPLOYER_PAPER_KIND_LABELS } from "@/modules/employer-papers/constants";
import { getEmployerPapersPanel, type EmployerPaperView } from "@/modules/employer-papers/queries";
import { expiryBadge, paperName, type PaperRequirementRef } from "@/modules/employer-papers/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

import { paperFields } from "./employer-paper-fields";

const UPLOAD_HINT = "PDF, JPG, PNG or WebP, up to 4 MB";

/**
 * Employer papers of one requirement (demand letter, power of attorney, contract, other) with their dates, expiry and
 * attestation. Staff only: requirements.view sees and opens them, requirements.manage adds, edits, replaces and deletes.
 */
export async function EmployerPapersCard({ ctx, requirement }: { ctx: StaffContext; requirement: PaperRequirementRef }) {
  if (!(await featureOn("ops.employer_papers"))) return null;
  const { papers, summary, countryUnknown, warningDays } = await getEmployerPapersPanel(ctx, requirement);
  const canManage = staffCan(ctx, "requirements.manage");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;

  return (
    <SectionCard
      title={`Employer papers (${papers.length})`}
      description={`Demand letter, power of attorney and employment contract for this requirement, with their dates. Only Venkat Sai staff can see them. Expiring = within ${warningDays} days (Settings, Recruitment).`}
      action={
        canManage ? (
          <ActionDialog
            title="Add an employer paper"
            size="lg"
            trigger={
              <Button size="sm" variant="outline" data-testid="employer-paper-add">
                Add paper
              </Button>
            }
          >
            <ActionForm action={addEmployerPaperAction} hidden={{ requirementId: requirement.id }} columns={2} fields={paperFields()} submitLabel="Add paper" resetOnSuccess testId="employer-paper-add-form">
              <FileUpload purpose="employer_paper" name="fileId" label="Paper (PDF or photo)" description={UPLOAD_HINT} required />
            </ActionForm>
          </ActionDialog>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {summary.missing.length ? (
          <Callout tone="warning" title="Missing papers">
            Not uploaded yet: {summary.missing.map((k) => EMPLOYER_PAPER_KIND_LABELS[k]).join(", ")}.
          </Callout>
        ) : null}
        {countryUnknown ? <p className="text-sm text-muted-foreground">The work country is not recorded, so missing papers are not flagged for this requirement.</p> : null}
        <FileList
          label="Employer papers"
          timeZone={timeZone}
          emptyTitle="No papers yet"
          emptyDescription={canManage ? "Add the demand letter, power of attorney and employment contract when the employer sends them." : "Staff who manage requirements add them here."}
          files={papers.map((paper) => {
            const name = paperName(paper.kind, paper.title);
            const expiry = expiryBadge(paper.expiry);
            return {
              id: paper.id,
              name,
              size: paper.file.sizeBytes,
              mimeType: paper.file.mimeType,
              href: paper.url,
              uploadedAt: paper.file.uploadedAt,
              description: <PaperDetails paper={paper} />,
              status: (
                <span className="flex flex-wrap items-center justify-end gap-1.5">
                  {paper.scan === "pending" ? (
                    <StatusBadge size="sm" tone="info">
                      Checking file
                    </StatusBadge>
                  ) : null}
                  {paper.scan === "failed" ? (
                    <StatusBadge size="sm" tone="danger">
                      Failed the security check, replace it
                    </StatusBadge>
                  ) : null}
                  <StatusBadge size="sm" tone={expiry.tone} srPrefix="Expiry:">
                    {expiry.label}
                  </StatusBadge>
                  <StatusBadge size="sm" tone={ATTESTATION_TONE[paper.attestationStatus]} srPrefix="Attestation:">
                    {ATTESTATION_LABELS[paper.attestationStatus]}
                  </StatusBadge>
                </span>
              ),
              actions: canManage ? <EditPaperDialog paper={paper} name={name} /> : undefined,
            };
          })}
        />
      </div>
    </SectionCard>
  );
}

/** Ref · Issued · Expires · Attested · Uploaded by, then the staff notes on their own lines. */
function PaperDetails({ paper }: { paper: EmployerPaperView }) {
  const facts: { key: string; node: ReactNode }[] = [];
  if (paper.referenceNumber) facts.push({ key: "ref", node: `Ref ${paper.referenceNumber}` });
  if (paper.issuedOn) facts.push({ key: "issued", node: <>Issued <DateText value={paper.issuedOn} dateOnly /></> });
  if (paper.expiresOn) facts.push({ key: "expires", node: <>Expires <DateText value={paper.expiresOn} dateOnly /></> });
  if (paper.attestedOn) facts.push({ key: "attested", node: <>Attested <DateText value={paper.attestedOn} dateOnly /></> });
  if (paper.uploadedByName) facts.push({ key: "by", node: `Uploaded by ${paper.uploadedByName}` });
  return (
    <>
      {facts.length ? (
        <span className="block">
          {facts.map((f, i) => (
            <Fragment key={f.key}>
              {i ? " · " : null}
              {f.node}
            </Fragment>
          ))}
        </span>
      ) : null}
      {paper.notes ? <span className="mt-1 block whitespace-pre-line text-foreground/80">{paper.notes}</span> : null}
    </>
  );
}

function EditPaperDialog({ paper, name }: { paper: EmployerPaperView; name: string }) {
  return (
    <ActionDialog
      title={`Edit ${name}`}
      size="lg"
      trigger={
        <Button size="sm" variant="ghost">
          Edit<span className="sr-only"> {name}</span>
        </Button>
      }
    >
      <div className="space-y-6">
        <ActionForm action={updateEmployerPaperAction} hidden={{ id: paper.id }} columns={2} fields={paperFields(paper)} submitLabel="Save" testId="employer-paper-edit-form">
          <FileUpload purpose="employer_paper" name="fileId" label="Replace the file (optional)" description={`${UPLOAD_HINT}. The current file is deleted when you save.`} />
        </ActionForm>
        <div className="border-t border-border pt-4">
          <ActionButton
            action={deleteEmployerPaperAction.bind(null, { id: paper.id })}
            variant="destructive"
            testId="employer-paper-delete"
            confirm={{ title: "Delete this paper?", description: "The file stops opening at once. This cannot be undone here.", confirmLabel: "Delete paper", destructive: true }}
          >
            Delete paper
          </ActionButton>
        </div>
      </div>
    </ActionDialog>
  );
}
