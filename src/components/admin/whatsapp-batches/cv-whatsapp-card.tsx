import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { staffTimeZone } from "@/app/admin/pipeline/_shared/server";
import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";
import { removeOptOutAction } from "@/modules/whatsapp-batches/actions";
import { cvWhatsappCard, type CvWhatsappCard } from "@/modules/whatsapp-batches/queries";
import { BATCH_PERMISSIONS, batchPath, LANGUAGE_LABELS, newBatchHref, OPT_OUT_REASON_LABELS, OPT_OUT_SCOPE_PHRASES } from "@/modules/whatsapp-batches/rules";

import { CvOptOutDialog } from "./opt-out-forms";

const LIST_LINK = "font-medium text-teal-strong underline underline-offset-4";

const ACCOUNT_BLOCK_TEXT = {
  all: "Their People Portal account has WhatsApp updates turned off, so batches leave this number out.",
  job_alerts: "Their People Portal account has WhatsApp job alerts turned off, so job alerts leave this number out.",
} as const;

/**
 * "WhatsApp messages" on the CV page (candidates.manage + candidates.view): whether the number opted out, the
 * messages staff sent it (by number, across CVs) and a single-person batch. Nothing while switched off or if loading
 * fails.
 */
export async function WhatsappCvCard({ cvSubmissionId }: { cvSubmissionId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, [...BATCH_PERMISSIONS])) return null;
  let data: CvWhatsappCard | null;
  try {
    if (!(await featureOn("ops.whatsapp_batches"))) return null;
    data = await cvWhatsappCard(ctx, cvSubmissionId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV WhatsApp card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data) return null;
  const tz = staffTimeZone(ctx);

  return (
    <SectionCard
      title="WhatsApp messages"
      description="Messages staff sent from WhatsApp batches to this mobile number."
      action={
        data.hasPhone && data.optOut?.scope !== "all" && data.accountBlock !== "all" ? (
          <Button asChild size="sm" variant="outline" className="min-h-11 md:min-h-7">
            <Link href={newBatchHref({ kind: "cv", id: data.cvSubmissionId })} data-testid="whatsapp-cv-message">
              <MessageCircle aria-hidden="true" />
              Message with a template
            </Link>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4 text-sm" data-testid="whatsapp-cv-card">
        {!data.hasPhone ? (
          <p className="text-muted-foreground">This CV has no mobile number we can use on WhatsApp.</p>
        ) : data.optOut ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex flex-wrap items-center gap-2">
              <StatusBadge size="sm" tone={data.optOut.scope === "all" ? "danger" : "warning"}>
                Opted out: {OPT_OUT_SCOPE_PHRASES[data.optOut.scope]}
              </StatusBadge>
              <span className="text-muted-foreground">{OPT_OUT_REASON_LABELS[data.optOut.reason]}</span>
            </p>
            <ActionButton
              action={removeOptOutAction.bind(null, { id: data.optOut.id })}
              variant="ghost"
              testId="whatsapp-cv-opt-out-remove"
              confirm={{
                title: "Remove the opt-out?",
                description: "Only do this when the person asks to get our WhatsApp messages again.",
                confirmLabel: "Remove opt-out",
                destructive: true,
              }}
            >
              Remove opt-out
            </ActionButton>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground">{data.phoneMasked} is not on the opt-out list.</p>
            <CvOptOutDialog cvSubmissionId={data.cvSubmissionId} />
          </div>
        )}
        {data.accountBlock ? <p className="text-muted-foreground">{ACCOUNT_BLOCK_TEXT[data.accountBlock]}</p> : null}

        {data.waiting.length ? (
          <div className="space-y-1">
            <p className="font-medium">Waiting in open batches</p>
            <ul className="space-y-1">
              {data.waiting.map((w) => (
                <li key={w.batchId}>
                  <Link href={batchPath(w.batchId)} className={LIST_LINK}>
                    {w.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {data.history.length ? (
          <div className="space-y-1">
            <p className="font-medium">
              Sent{data.sentTotal > data.history.length ? ` (latest ${data.history.length} of ${data.sentTotal})` : ""}
            </p>
            <ul className="space-y-1.5">
              {data.history.map((h) => (
                <li key={`${h.batchId}-${h.doneAt?.toISOString() ?? ""}`} className="flex flex-wrap items-baseline gap-x-2">
                  <DateText value={h.doneAt} mode="datetime" timeZone={tz} />
                  <span>
                    {h.templateTitle} ({LANGUAGE_LABELS[h.language]})
                  </span>
                  <Link href={batchPath(h.batchId)} className={LIST_LINK}>
                    {h.title}
                  </Link>
                  {h.doneByName ? <span className="text-muted-foreground">by {h.doneByName}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : data.hasPhone ? (
          <p className="text-muted-foreground">No WhatsApp batch messages sent to this number yet.</p>
        ) : null}
      </div>
    </SectionCard>
  );
}
