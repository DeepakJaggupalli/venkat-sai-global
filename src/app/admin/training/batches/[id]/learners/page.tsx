import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { enrolLearnersAction } from "@/modules/training/batch-days-actions";
import { listEnrolSuggestions, type EnrolSuggestion } from "@/modules/training/batch-learners";
import { ENROLMENT_STATUS_LABELS } from "@/modules/training/constants";
import { getBatchForActor } from "@/modules/training/queries";
import { ACTIVE_ENROLMENT_STATUSES } from "@/modules/training/rules";

import { isUuid, orNotFound } from "../../../../pipeline/_shared/server";
import { StaffForm } from "../../../../pipeline/_shared/staff-form";
import { BatchSectionHeader } from "../_components/batch-section-header";

export const metadata: Metadata = { title: "Add learners · Batch · Training" };

const SOURCE_LABELS: Record<EnrolSuggestion["source"], string> = { booking: "Booking", cv: "CV", profile: "People Portal" };

function SuggestionList({ rows, legend }: { rows: EnrolSuggestion[]; legend: string }) {
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-medium">{legend}</legend>
      <ul className="space-y-2">
        {rows.map((r) => {
          const id = `pick-${r.key}`;
          const inBatch = r.enrolmentStatus !== null && ACTIVE_ENROLMENT_STATUSES.includes(r.enrolmentStatus);
          return (
            <li key={r.key} className="flex flex-wrap items-start gap-2.5" data-testid="learner-suggestion">
              {r.candidateId && !inBatch ? <input id={id} type="checkbox" name="candidateIds[]" value={r.candidateId} className="mt-1 size-4 accent-teal" /> : <span className="size-4 shrink-0" aria-hidden="true" />}
              <Label htmlFor={r.candidateId && !inBatch ? id : undefined} className="grid gap-0.5 font-normal">
                <span className="font-medium">{r.name}</span>
                <span className="text-xs text-muted-foreground">
                  {SOURCE_LABELS[r.source]}
                  {r.reference ? ` ${r.reference}` : ""}
                  {r.date ? ` · ${r.date}` : ""}
                </span>
              </Label>
              <span className="ml-auto flex shrink-0 items-center gap-2 text-xs">
                {r.enrolmentStatus ? (
                  <StatusBadge size="sm" tone={inBatch ? "success" : "neutral"}>
                    {inBatch ? `In batch: ${ENROLMENT_STATUS_LABELS[r.enrolmentStatus]}` : ENROLMENT_STATUS_LABELS[r.enrolmentStatus]}
                  </StatusBadge>
                ) : null}
                {!r.candidateId && r.href ? (
                  <Link href={r.href} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                    No People Portal account yet: open {r.source === "cv" || r.href.includes("/cv-submissions/") ? "CV" : "booking"}
                  </Link>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** /admin/training/batches/[id]/learners?q=: enrol People Portal profiles found from the course's bookings and a search. */
export default async function BatchLearnersPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff("training.manage");
  await requireFeature("training.batch_attendance");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const { batch, course } = await orNotFound(getBatchForActor(staff, id));
  if (batch.organizationId !== null) notFound();
  const q = (sp(query, "q") ?? "").trim().slice(0, 80);
  const suggestions = await listEnrolSuggestions(staff, batch.id, q);
  const closed = batch.status === "completed" || batch.status === "cancelled";
  const seats = batch.capacity ? `${batch.enrolledCount} of ${batch.capacity} seats taken.` : `${batch.enrolledCount} seats taken (no fixed limit).`;
  // The form stays while any row is listed, also once everyone in it is enrolled: unmounting it with the refreshed page
  // would drop the success message of the enrolment that emptied it.
  const listed = suggestions.bookings.length + suggestions.results.length > 0;
  const lists = (
    <div className="space-y-4">
      {suggestions.bookingsAvailable ? (
        suggestions.bookings.length ? (
          <SuggestionList rows={suggestions.bookings} legend="Training bookings for this course" />
        ) : (
          <p className="text-sm text-muted-foreground">No training bookings for this course around the batch dates.</p>
        )
      ) : (
        <p className="text-sm text-muted-foreground">Bookings are shown to staff who can manage bookings and view candidates.</p>
      )}
      {q && suggestions.searchAvailable ? (
        suggestions.results.length ? (
          <SuggestionList rows={suggestions.results} legend={`Search results for “${q}”`} />
        ) : (
          <p className="text-sm text-muted-foreground">Nobody found for “{q}”.</p>
        )
      ) : null}
    </div>
  );

  return (
    <div className="space-y-6">
      <BatchSectionHeader staff={staff} batch={batch} course={course} section="Add learners" />

      <Callout tone="info" title="Only people with their own account">
        Trainees are enrolled from their People Portal account. Someone without one signs up with their own phone number first, then appears here. {seats}
      </Callout>

      {suggestions.searchAvailable ? (
        <SectionCard title="Find people">
          <form method="get" className="flex flex-col gap-2 sm:flex-row sm:items-end" role="search">
            <div className="grid flex-1 gap-1.5">
              <Label htmlFor="learner-q">Name or CV reference</Label>
              <Input id="learner-q" name="q" defaultValue={q} minLength={2} maxLength={80} placeholder="e.g. Ravi Kumar or VSG-CVS-000123" />
            </div>
            <Button type="submit" variant="outline">
              <Search aria-hidden="true" /> Search
            </Button>
          </form>
        </SectionCard>
      ) : null}

      <SectionCard title="Choose learners" description="Ticked people are enrolled at once and told by notification. A full batch stops at its last seat.">
        {closed ? (
          <EmptyState size="sm" variant="plain" title="This batch is closed" description="Completed and cancelled batches take no new learners." />
        ) : listed ? (
          <StaffForm action={enrolLearnersAction} hidden={{ batchId: batch.id }} submitLabel="Enrol selected" resetOnSuccess testId="enrol-learners-form">
            {lists}
          </StaffForm>
        ) : (
          lists
        )}
      </SectionCard>
    </div>
  );
}
