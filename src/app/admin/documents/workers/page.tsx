import { HardHat } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { ActionForm } from "@/components/admin/action-form";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { DOCUMENT_STATUS_LABELS, DOCUMENT_STATUS_TONE, DOCUMENTS_ADMIN_PATH, printDate, WORKER_STATUS_LABELS } from "@/modules/documents/content";
import { listWorkers } from "@/modules/documents/service";
import { requireStaff } from "@/modules/identity/authz";

import { BulkSelect } from "../_components/bulk-select";
import { addWorkerAction, addWorkersBulkAction, makeExperienceCertificatesAction, markWorkersLeftAction, updateWorkerAction } from "../actions";

export const metadata: Metadata = { title: "Workshop workers" };

/**
 * People who worked at the workshop. Marking someone as left makes their experience certificate for approval; you can
 * also make one for someone still working ("has been working with us since ...").
 */
export default async function WorkersPage() {
  const ctx = await requireStaff("training.certificates");
  const workers = await listWorkers(ctx);

  const rows = workers.map((w) => ({
    id: w.id,
    content: (
      <div className="space-y-2" data-testid="worker-row">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium text-navy">{w.fullName}</p>
            <p className="text-sm text-muted-foreground">{[w.designation, w.phone, w.passportNumber ? `Passport ${w.passportNumber}` : null].filter(Boolean).join(" · ")}</p>
            <p className="text-xs text-muted-foreground">{[w.joinedOn ? `Joined ${printDate(w.joinedOn)}` : null, w.leftOn ? `left ${printDate(w.leftOn)}` : null].filter(Boolean).join(", ") || "No dates yet"}</p>
          </div>
          <StatusBadge size="sm" tone={w.status === "working" ? "info" : "neutral"}>
            {WORKER_STATUS_LABELS[w.status]}
          </StatusBadge>
        </div>
        {w.documents.length ? (
          <ul className="flex flex-wrap gap-2">
            {w.documents.map((d) => (
              <li key={d.id}>
                <Link href={`${DOCUMENTS_ADMIN_PATH}/${d.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs hover:border-teal/50">
                  Experience certificate
                  <StatusBadge size="sm" tone={DOCUMENT_STATUS_TONE[d.status]}>
                    {DOCUMENT_STATUS_LABELS[d.status]}
                  </StatusBadge>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Edit details</summary>
          <div className="mt-3">
            <ActionForm
              action={updateWorkerAction}
              hidden={{ id: w.id }}
              submitLabel="Save"
              columns={2}
              fields={[
                { name: "fullName", label: "Name (as printed)", defaultValue: w.fullName },
                { name: "designation", label: "Designation", defaultValue: w.designation },
                { name: "phone", label: "WhatsApp number", kind: "tel", optional: true, defaultValue: w.phone ?? "" },
                { name: "email", label: "Email", kind: "email", optional: true, defaultValue: w.email ?? "" },
                { name: "passportNumber", label: "Passport number (printed if filled)", optional: true, defaultValue: w.passportNumber ?? "" },
                { name: "joinedOn", label: "Joined on", kind: "date", optional: true, defaultValue: w.joinedOn ?? "" },
                { name: "leftOn", label: "Left on", kind: "date", optional: true, defaultValue: w.leftOn ?? "" },
                { name: "workDone", label: "Work done (printed on the certificate)", kind: "textarea", optional: true, rows: 2, wide: true, defaultValue: w.workDone ?? "" },
              ]}
            />
          </div>
        </details>
      </div>
    ),
  }));

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="documents.enabled" />
      <FeatureOffNotice feature="documents.experience_certificates" />
      <PageHeader
        title="Workshop workers"
        description="Everyone who works or worked at the workshop. When you mark someone as left, their experience certificate is made and waits for your approval. You can also make one now for someone still working."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Certificates and letters", href: DOCUMENTS_ADMIN_PATH }, { label: "Workshop workers" }]}
      />

      {rows.length ? (
        <BulkSelect
          label="workers"
          testId="worker-list"
          rows={rows}
          actions={[
            { label: "Mark left (make certificate)", action: markWorkersLeftAction, confirm: "Mark {n} worker(s) as left today (unless a date is set)? Their experience certificates will be made for approval.", testId: "mark-left" },
            { label: "Make certificate now", action: makeExperienceCertificatesAction, variant: "outline", testId: "make-experience" },
          ]}
        />
      ) : (
        <EmptyState icon={<HardHat />} title="No workers yet" description="Add them below, one by one or many at once." />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Add many at once" description="One per line: name, designation, joining date, leaving date (dates like 01-03-2024; leave the leaving date out for someone still working).">
          <ActionForm
            action={addWorkersBulkAction}
            submitLabel="Add workers"
            resetOnSuccess
            testId="bulk-workers-form"
            fields={[
              { name: "lines", label: "Workers", kind: "textarea", rows: 7, placeholder: "Ramesh Babu, Pipe welder 6G, 01-03-2022, 30-09-2025\nSuresh K, Fitter, 15-06-2023" },
              { name: "designation", label: "Designation for lines without one", optional: true, placeholder: "e.g. Welder" },
              { name: "workDone", label: "Work done, for all (printed on the certificate)", kind: "textarea", optional: true, rows: 2, placeholder: "e.g. SMAW and GTAW pipe welding up to 6G, structural fabrication" },
            ]}
          />
        </SectionCard>
        <SectionCard title="Add one worker" description="Fill the leaving date if the person already left: the experience certificate is made straight away.">
          <ActionForm
            action={addWorkerAction}
            submitLabel="Add worker"
            columns={2}
            resetOnSuccess
            testId="add-worker-form"
            fields={[
              { name: "fullName", label: "Name (as printed)", placeholder: "Full name in English letters" },
              { name: "designation", label: "Designation", placeholder: "e.g. Pipe welder (6G)" },
              { name: "phone", label: "WhatsApp number", kind: "tel", optional: true },
              { name: "email", label: "Email", kind: "email", optional: true },
              { name: "passportNumber", label: "Passport number (printed if filled)", optional: true },
              { name: "joinedOn", label: "Joined on", kind: "date", optional: true },
              { name: "leftOn", label: "Left on", kind: "date", optional: true },
              { name: "workDone", label: "Work done (printed on the certificate)", kind: "textarea", optional: true, rows: 2, wide: true },
            ]}
          />
        </SectionCard>
      </div>
    </div>
  );
}
