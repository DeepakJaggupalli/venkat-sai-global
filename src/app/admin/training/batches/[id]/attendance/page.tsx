import { ChevronLeft, ChevronRight, FileDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Callout } from "@/components/shared/callout";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { listAttendanceCertificateRows } from "@/modules/training/attendance-certificates";
import { getDayRegister, getRegisterSummary } from "@/modules/training/batch-days";
import { dayParamSchema } from "@/modules/training/batch-days-schemas";
import { addDays } from "@/modules/training/rules";
import { sheetPeriods, weekStart } from "@/modules/training/timetable";

import { isUuid, orNotFound } from "../../../../pipeline/_shared/server";
import { BatchSectionHeader } from "../_components/batch-section-header";
import { CertificatesCard } from "./certificates-card";
import { DayRegister } from "./day-register";

export const metadata: Metadata = { title: "Attendance · Batch · Training" };

function longDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

/** "2 Sep" for a sheet link. */
function dayMonth(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

/** /admin/training/batches/[id]/attendance?date=YYYY-MM-DD: one day's register, everyone's attendance, sheets and certificates. */
export default async function BatchAttendancePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(["training.view", "training.manage"], "any");
  await requireFeature("training.batch_attendance");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const parsed = dayParamSchema.safeParse(sp(query, "date"));
  const register = await orNotFound(getDayRegister(staff, id, parsed.success ? parsed.data : undefined));
  const { batch, course, date, today } = register;
  const venkatSai = batch.organizationId === null;
  const canCertify = staffCan(staff, "training.certificates");
  const [summary, certificates, documentsOn] = await Promise.all([
    getRegisterSummary(staff, batch.id),
    venkatSai ? listAttendanceCertificateRows(staff, batch.id) : Promise.resolve(null),
    featureOn("documents.enabled"),
  ]);
  const base = `/admin/training/batches/${batch.id}`;
  const sheet = `${base}/attendance-sheet`;
  const monday = weekStart(today);
  const canSave = register.writable && staffCan(staff, "training.manage");
  // A sheet holds at most 62 days, so a longer batch gets one link per period.
  const periods = sheetPeriods(batch, summary.firstDate, today);

  return (
    <div className="space-y-6">
      <BatchSectionHeader
        staff={staff}
        batch={batch}
        course={course}
        section="Attendance"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`${sheet}?from=${monday}&to=${addDays(monday, 6)}`} data-testid="sheet-week">
                <FileDown aria-hidden="true" /> Sheet for this week
              </a>
            </Button>
            {periods.map((p) => (
              <Button key={p.from} asChild variant="outline" size="sm">
                <a href={`${sheet}?from=${p.from}&to=${p.to}`} data-testid="sheet-batch">
                  <FileDown aria-hidden="true" /> {periods.length === 1 ? "Sheet for the whole batch" : `Sheet for ${dayMonth(p.from)} to ${dayMonth(p.to)}`}
                </a>
              </Button>
            ))}
            <Button asChild variant="ghost" size="sm">
              <a href={`${sheet}?blank=1`} data-testid="sheet-blank">
                <FileDown aria-hidden="true" /> Blank sheet
              </a>
            </Button>
          </div>
        }
      />

      <SectionCard title={longDate(date)} description={register.session?.topic ? `Topic: ${register.session.topic}` : "Mark everyone, then save. You can correct an earlier day by choosing its date."}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`${base}/attendance?date=${addDays(date, -1)}`}>
                <ChevronLeft aria-hidden="true" /> Previous day
              </Link>
            </Button>
            <form method="get" className="flex items-end gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="register-date">Date</Label>
                <Input id="register-date" type="date" name="date" defaultValue={date} max={today} className="w-44" />
              </div>
              <Button type="submit" variant="outline" size="sm">
                Show
              </Button>
            </form>
            {date < today ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`${base}/attendance?date=${addDays(date, 1)}`}>
                  Next day <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
            {date !== today ? (
              <Button asChild variant="ghost" size="sm">
                <Link href={`${base}/attendance`}>Today</Link>
              </Button>
            ) : null}
          </div>

          {register.closedReason ? (
            <Callout tone="neutral">{register.closedReason}</Callout>
          ) : register.hasTimetable && !register.isClassDay ? (
            <Callout tone="info" title="Not a class day">
              This date is not one of the batch&apos;s class days. You can still take attendance if a class was held.
            </Callout>
          ) : null}

          {register.learners.length ? (
            <DayRegister
              key={date}
              batchId={batch.id}
              date={date}
              dateLabel={longDate(date)}
              learners={register.learners.map((l) => ({ enrolmentId: l.enrolmentId, name: l.name }))}
              marks={register.marks}
              topic={register.session?.topic ?? null}
              canSave={canSave}
            />
          ) : (
            <EmptyState size="sm" title="No trainees to mark yet" description="Attendance is taken for confirmed and in-progress trainees." primaryAction={venkatSai && staffCan(staff, "training.manage") ? { label: "Add learners", href: `${base}/learners` } : undefined} />
          )}
        </div>
      </SectionCard>

      <SectionCard title="Attendance so far" description={`${summary.days} ${summary.days === 1 ? "day" : "days"} saved. On leave does not count against a trainee.`} flush>
        <DataTable
          caption="Attendance of each trainee"
          rows={summary.rows}
          getRowId={(r) => r.enrolmentId}
          columns={[
            { id: "name", header: "Trainee", primary: true, cell: (r) => <span className="font-medium">{r.name}</span> },
            { id: "percent", header: "Attendance", align: "right", cell: (r) => (r.summary.percent === null ? "—" : `${r.summary.percent}%`) },
            { id: "days", header: "Days attended", align: "right", cell: (r) => `${r.summary.attended} of ${r.summary.counted}` },
            { id: "late", header: "Late", align: "right", hideOnMobile: true, cell: (r) => r.summary.late },
            { id: "leave", header: "On leave", align: "right", hideOnMobile: true, cell: (r) => r.summary.excused },
          ]}
          empty={<EmptyState size="sm" variant="plain" title="No trainees yet" />}
        />
      </SectionCard>

      {certificates && documentsOn ? <CertificatesCard batchId={batch.id} rows={certificates.rows} minPercent={certificates.minPercent} canCertify={canCertify} /> : null}
    </div>
  );
}
