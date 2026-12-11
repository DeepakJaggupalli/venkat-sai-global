import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { staffTimeZone } from "@/app/admin/pipeline/_shared/server";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { getPersonRequestsCard, type PersonRequestsCard } from "@/modules/document-requests/queries";
import { adminRequestHref, REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES, WHATSAPP_KIND_LABELS, whatsappRoutePath } from "@/modules/document-requests/rules";
import type { Subject } from "@/modules/document-requests/schemas";
import { featureOn } from "@/modules/settings/feature-gate";

import { RequestItems } from "./request-items";
import { AskForDocumentsDialog } from "./request-form";

const LIST_LINK = "font-medium text-teal-strong underline underline-offset-4";

/**
 * "Document requests" on the CV page and the candidate page (candidates.manage): the open request with its documents
 * and the WhatsApp button, earlier requests in short, and "Ask for documents". DOM id `document-requests` (other
 * pages link to it). Nothing while switched off or if loading fails.
 */
export async function PersonDocumentRequestsCard({ subject }: { subject: Subject }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, ["candidates.view", "candidates.manage"])) return null;
  let data: PersonRequestsCard;
  try {
    if (!(await featureOn("ops.document_requests"))) return null;
    data = await getPersonRequestsCard(ctx, subject);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Document requests card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  const tz = staffTimeZone(ctx);
  const open = data.open && data.open.state === "open" ? data.open : null;
  const canWhatsapp = Boolean(open && staffCan(ctx, "candidates.view_contact") && data.hasPhone && !data.optedOut && open.counts.toSend > 0);

  return (
    <SectionCard
      id="document-requests"
      title="Document requests"
      description="Ask the person for specific documents with one private link. Accepted files are added to the documents here."
      action={<AskForDocumentsDialog subject={subject} openCode={open?.code ?? null} />}
    >
      <div className="space-y-4 text-sm" data-testid="drq-person-card">
        {data.optedOut ? (
          <p>
            <StatusBadge size="sm" tone="warning">
              WhatsApp off
            </StatusBadge>{" "}
            This number asked not to get WhatsApp messages. Call them, or copy the link from the request page and send it another way.
          </p>
        ) : null}
        {data.open ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={adminRequestHref(data.open.id)} className={LIST_LINK} data-testid="drq-open-link">
                {data.open.code}
              </Link>
              <StatusBadge size="sm" tone={REQUEST_STATUS_TONES[data.open.state]}>
                {REQUEST_STATUS_LABELS[data.open.state]}
              </StatusBadge>
              <span className="text-muted-foreground">
                Link works until <DateText value={data.open.expiresAt} timeZone={tz} /> ·{" "}
                {data.open.lastSentAt ? (
                  <>
                    last sent <DateText value={data.open.lastSentAt} timeZone={tz} />
                  </>
                ) : (
                  "not sent yet"
                )}
              </span>
            </div>
            <RequestItems items={data.open.items} state={data.open.state} canOpenFiles={data.open.canOpenFiles} timeZone={tz} />
            <div className="flex flex-wrap gap-2">
              {canWhatsapp && open ? (
                <Button asChild size="sm">
                  {/* A plain link (never prefetched): the route reveals and logs the number. */}
                  <a href={whatsappRoutePath(open.id)} target="_blank" rel="noopener noreferrer" data-testid="drq-whatsapp">
                    <MessageCircle aria-hidden="true" />
                    {WHATSAPP_KIND_LABELS[open.nextKind]}
                  </a>
                </Button>
              ) : null}
              <Button asChild size="sm" variant="outline">
                <Link href={adminRequestHref(data.open.id)}>Open the request to review</Link>
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">No open request.</p>
        )}
        {data.closed.length ? (
          <details>
            <summary className="cursor-pointer font-medium text-foreground">Earlier requests ({data.closed.length})</summary>
            <ul className="mt-2 space-y-1">
              {data.closed.map((r) => (
                <li key={r.id}>
                  <Link href={adminRequestHref(r.id)} className={LIST_LINK}>
                    {r.code}
                  </Link>{" "}
                  · {REQUEST_STATUS_LABELS[r.state]}
                  {r.closedAt ? (
                    <>
                      {" "}
                      <DateText value={r.closedAt} timeZone={tz} />
                    </>
                  ) : null}{" "}
                  · {r.counts.accepted} of {r.counts.total} accepted
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </SectionCard>
  );
}
