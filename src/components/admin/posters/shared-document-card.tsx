import { FileText } from "lucide-react";

import { FileLink } from "@/components/files";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { env } from "@/lib/env";
import { ATTESTATION_LABELS, ATTESTATION_VALUES, EMPLOYER_PAPER_KIND_LABELS, EMPLOYER_PAPER_KIND_VALUES } from "@/modules/employer-papers/constants";
import { SHARED_UPLOAD_TTL_MINUTES } from "@/modules/files/shared-uploads";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { listKeepRequirementOptions, type StaffSharedDocument } from "@/modules/recruitment-posters/share-documents";
import { featureOn } from "@/modules/settings/feature-gate";

import { KeepDocumentForm } from "./keep-document-form";

/** The page's loader and error texts, so "Post requirement" needs one import for the whole document flow. */
export { sharedDocumentErrorText, sharedDocumentForPage } from "@/modules/recruitment-posters/share-documents";

const kindOptions = EMPLOYER_PAPER_KIND_VALUES.map((value) => ({ value, label: EMPLOYER_PAPER_KIND_LABELS[value] }));
const attestationOptions = ATTESTATION_VALUES.map((value) => ({ value, label: ATTESTATION_LABELS[value] }));

/**
 * The PDF or Word file a staff member shared to the installed app (switch site.share_documents_staff), shown above
 * the poster form on Post requirement. Staff only and never posted: the poster still needs a photo. With
 * requirements.manage and ops.employer_papers on, it can be kept as an employer paper of a requirement.
 */
export async function SharedDocumentCard({ ctx, doc }: { ctx: StaffContext; doc: StaffSharedDocument }) {
  const canKeep = staffCan(ctx, "requirements.manage") && (await featureOn("ops.employer_papers"));
  const requirements = canKeep && doc.keepable ? await listKeepRequirementOptions(ctx) : [];
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;

  return (
    <SectionCard
      icon={<FileText aria-hidden="true" className="size-5" />}
      title="Shared document"
      description="Only you can open it. It is not posted to the website or social channels and never shown to candidates."
    >
      <div className="space-y-4">
        <div className="space-y-1">
          <FileLink file={{ name: doc.name, mimeType: doc.mimeType, size: doc.size, url: doc.viewUrl }} />
          <p className="text-sm text-muted-foreground">
            {doc.mimeLabel} file. Kept for {SHARED_UPLOAD_TTL_MINUTES / 60} hours (until <DateText value={doc.expiresAt} mode="datetime" timeZone={timeZone} />)
            {canKeep && doc.keepable ? " unless you keep it with a requirement." : ", then deleted."}
          </p>
        </div>
        <p className="text-sm">
          A poster needs a photo. Choose the poster image below; the document itself is not posted.
          {doc.sharedText || doc.sharedTitle ? " The message shared with it is filled in below." : null}
        </p>
        {canKeep ? (
          doc.keepable ? (
            <div className="space-y-3 border-t pt-4">
              <h3 className="text-sm font-semibold">Keep with a requirement</h3>
              <KeepDocumentForm token={doc.token} requirements={requirements} kinds={kindOptions} attestations={attestationOptions} />
            </div>
          ) : (
            <p className="border-t pt-4 text-sm text-muted-foreground">
              Employer papers must be a PDF or a photo. To keep this Word file with a requirement, save it as PDF and add it on the requirement page.
            </p>
          )
        ) : null}
      </div>
    </SectionCard>
  );
}
