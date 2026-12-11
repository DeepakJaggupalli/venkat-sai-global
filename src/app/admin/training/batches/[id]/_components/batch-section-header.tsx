import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import type { StaffContext } from "@/modules/identity/authz";
import { BATCH_STATUS_LABELS } from "@/modules/training/constants";
import type { BatchRow, CourseRow } from "@/modules/training/types";

import { statusTone } from "../../../../pipeline/_shared/status";
import { BatchTabs } from "./batch-tabs";

/** Header and tabs shared by the batch's Attendance, Trade test and Add learners pages. */
export function BatchSectionHeader({ staff, batch, course, section, actions }: { staff: StaffContext; batch: BatchRow; course: CourseRow; section: string; actions?: ReactNode }) {
  return (
    <div className="space-y-4">
      <PageHeader
        title={`${section}: ${batch.title}`}
        eyebrow={<span className="font-mono">{batch.code}</span>}
        status={<StatusBadge tone={statusTone(batch.status)}>{BATCH_STATUS_LABELS[batch.status]}</StatusBadge>}
        description={
          <Link href={`/admin/training/courses/${course.id}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
            {course.title}
          </Link>
        }
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "Training", href: "/admin/training" },
          { label: "Batches", href: "/admin/training/batches" },
          { label: batch.title, href: `/admin/training/batches/${batch.id}` },
          { label: section },
        ]}
        actions={actions}
      />
      <BatchTabs staff={staff} batchId={batch.id} venkatSai={batch.organizationId === null} />
    </div>
  );
}
