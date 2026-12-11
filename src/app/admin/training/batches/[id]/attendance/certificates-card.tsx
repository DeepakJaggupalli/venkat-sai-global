import { Printer } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DOCUMENT_STATUS_LABELS, DOCUMENT_STATUS_TONE } from "@/modules/documents/content";
import { ATTENDANCE_DISCLAIMER } from "@/modules/documents/templates";
import type { AttendanceCertificateRow } from "@/modules/training/attendance-certificates";
import { makeAttendanceCertificatesAction } from "@/modules/training/batch-days-actions";

import { StaffForm } from "../../../../pipeline/_shared/staff-form";

/**
 * Certificates of attendance for the batch: who is eligible and why not, make them (optionally approved at once),
 * and print the approved ones. Staff without training.certificates see the list only.
 */
export function CertificatesCard({ batchId, rows, minPercent, canCertify }: { batchId: string; rows: AttendanceCertificateRow[]; minPercent: number; canCertify: boolean }) {
  const approved = rows.filter((r) => r.document?.status === "approved").length;
  const list = (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-medium">Trainees</legend>
      <ul className="space-y-2">
        {rows.map((r) => {
          const id = `cert-${r.enrolmentId}`;
          const selectable = canCertify && r.check.ok && !r.document;
          return (
            <li key={r.enrolmentId} className="flex items-start gap-2.5" data-testid="certificate-row">
              {canCertify ? <input id={id} type="checkbox" name="enrolmentIds[]" value={r.enrolmentId} className="mt-1 size-4 accent-teal" defaultChecked={selectable} disabled={!selectable} /> : null}
              <Label htmlFor={canCertify ? id : undefined} className="grid gap-0.5 font-normal">
                <span className="font-medium">{r.name}</span>
                <span className="text-xs text-muted-foreground">
                  {r.sentence ?? "No class day marked yet"}
                  {!r.check.ok && !r.document ? ` · ${r.check.message}` : ""}
                </span>
              </Label>
              {r.document ? (
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  <StatusBadge size="sm" tone={DOCUMENT_STATUS_TONE[r.document.status]}>
                    {DOCUMENT_STATUS_LABELS[r.document.status]}
                  </StatusBadge>
                  {canCertify ? (
                    <Link href={`/admin/documents/${r.document.id}`} className="text-xs font-medium text-teal-strong underline-offset-4 hover:underline">
                      {r.document.code}
                    </Link>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );

  return (
    <SectionCard
      title="Certificates of attendance"
      description={`Made when the trainee or the batch has completed. The certificate prints the real attendance and always says: “${ATTENDANCE_DISCLAIMER}”${minPercent ? ` Lowest attendance set in Settings: ${minPercent}%.` : ""}`}
      action={
        approved && canCertify ? (
          <Button asChild variant="outline" size="sm">
            <a href={`/admin/training/batches/${batchId}/attendance-certificates`} data-testid="print-attendance-certificates">
              <Printer aria-hidden="true" /> Print approved ({approved})
            </a>
          </Button>
        ) : undefined
      }
    >
      {!rows.length ? (
        <EmptyState size="sm" variant="plain" title="No trainees yet" description="Certificates of attendance are made for trainees of this batch." />
      ) : canCertify ? (
        <StaffForm
          action={makeAttendanceCertificatesAction}
          hidden={{ batchId }}
          submitLabel="Make certificates of attendance"
          fields={[{ name: "approveNow", label: "Approve them now (the trainees are told and can download them)", kind: "checkbox" }]}
          testId="attendance-certificates-form"
        >
          {list}
        </StaffForm>
      ) : (
        list
      )}
    </SectionCard>
  );
}
