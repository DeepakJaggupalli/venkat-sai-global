import { CheckCircle2, ExternalLink, Pencil, Play, RotateCcw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { listStaffOptions } from "@/components/admin/queries";
import { HelpNumbers } from "@/components/help-requests/help-numbers";
import { Callout } from "@/components/shared/callout";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline } from "@/components/shared/timeline";
import { Button } from "@/components/ui/button";
import { EMERGENCY_CASE_KINDS } from "@/db/schema/worker-welfare";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { requireStaff } from "@/modules/identity/authz";
import { BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";
import { requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";
import { addEmergencyCaseNoteAction, closeEmergencyCaseAction, editEmergencyCaseAction, workOnEmergencyCaseAction } from "@/modules/worker-welfare/actions";
import { checklistFor, type ChecklistLink } from "@/modules/worker-welfare/checklists";
import { EMERGENCY_KIND_LABELS, EMERGENCY_KIND_TONE, EMERGENCY_STATUS_LABELS, EMERGENCY_STATUS_TONE, EMERGENCY_UPDATE_LABELS } from "@/modules/worker-welfare/labels";
import { emergencyStaleHours, getEmergencyCase, type EmergencyCaseDetail } from "@/modules/worker-welfare/queries";
import { EMERGENCIES_FEATURE, EMERGENCIES_PATH, EMERGENCY_PERMISSION, helplineHref, isStale } from "@/modules/worker-welfare/rules";

import { CaseChecklist, type CaseChecklistLink } from "../_components/case-checklist";

export const metadata: Metadata = { title: "Emergency case" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK = "font-medium text-teal-strong underline underline-offset-4";

/** Official links for a checklist step: the embassy from the reviewed country pages, MADAD, eMigrate, the insurer. */
function stepLinks(link: ChecklistLink | undefined, d: EmergencyCaseDetail): CaseChecklistLink[] {
  if (link === "embassy") return (d.contacts.embassy?.links ?? []).map((l) => ({ label: l.label, href: l.url, external: true }));
  if (link === "madad") return [{ label: BEFORE_YOU_FLY_SOURCES.madad.label, href: BEFORE_YOU_FLY_SOURCES.madad.url, external: true }];
  if (link === "emigrate") return [{ label: BEFORE_YOU_FLY_SOURCES.emigrate.label, href: BEFORE_YOU_FLY_SOURCES.emigrate.url, external: true }];
  if (link === "insurer") {
    const href = helplineHref(d.insurer?.helpline ?? null);
    return href ? [{ label: `${d.insurer?.name ?? "Insurer"}: ${d.insurer?.helpline}`, href, external: href.startsWith("https://") }] : [];
  }
  return [];
}

/** One emergency case: checklist, timeline, notes, details, owner, status and the official contacts. */
export default async function EmergencyCasePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await requireFeature(EMERGENCIES_FEATURE);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const d = await getEmergencyCase(ctx, id);
  if (!d) notFound();
  const c = d.case;
  const closed = c.status === "closed";
  const [staff, countries, staleHours] = await Promise.all([closed ? Promise.resolve([]) : listStaffOptions({ permission: EMERGENCY_PERMISSION }), closed ? Promise.resolve([]) : countryOptions(), emergencyStaleHours()]);
  const tz = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;

  const steps = checklistFor(c.kind).map((s) => {
    const done = c.checklist[s.key];
    const by = done?.byUserId ? d.stepPeople[done.byUserId] : null;
    return {
      key: s.key,
      label: s.label,
      done: Boolean(done),
      doneText: done ? `Done ${formatDateTime(done.doneAt, { timeZone: tz })}${by ? ` by ${by}` : ""}` : null,
      links: stepLinks(s.link, d),
    };
  });
  const doneCount = steps.filter((s) => s.done).length;
  const insurerHref = helplineHref(d.insurer?.helpline ?? null);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={<span className="font-mono">{c.code}</span>}
        title={`${EMERGENCY_KIND_LABELS[c.kind]}: ${c.personName}`}
        status={
          <span className="flex flex-wrap gap-2">
            <StatusBadge tone={EMERGENCY_STATUS_TONE[c.status]}>{EMERGENCY_STATUS_LABELS[c.status]}</StatusBadge>
            <StatusBadge tone={EMERGENCY_KIND_TONE[c.kind]}>{EMERGENCY_KIND_LABELS[c.kind]}</StatusBadge>
          </span>
        }
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Emergency cases", href: EMERGENCIES_PATH }, { label: c.code }]}
        meta={d.ownerName ? <span className="text-sm text-muted-foreground">Owner: {d.ownerName}</span> : null}
      />
      {isStale(c, new Date(), staleHours) ? (
        <Callout tone="warning" title={`No update for over ${staleHours} hours`}>
          Call the family or the employer and add what you learn to the timeline, even when nothing has changed.
        </Callout>
      ) : null}
      {closed && c.outcome ? (
        <Callout tone="success" title="Closed">
          {c.outcome}
        </Callout>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="Checklist" description={`${doneCount} of ${steps.length} steps done. These are reminders, not legal advice: follow what the embassy and the insurer tell you.`}>
            <CaseChecklist caseId={c.id} steps={steps} readOnly={closed} />
          </SectionCard>
          {!closed ? (
            <SectionCard title="Add to the timeline">
              <ActionForm
                action={addEmergencyCaseNoteAction}
                hidden={{ id: c.id }}
                submitLabel="Add"
                resetOnSuccess
                fields={[
                  {
                    name: "kind",
                    label: "Type",
                    kind: "select",
                    required: true,
                    options: [
                      { value: "note", label: EMERGENCY_UPDATE_LABELS.note },
                      { value: "contact", label: EMERGENCY_UPDATE_LABELS.contact },
                    ],
                    defaultValue: "note",
                  },
                  { name: "body", label: "What happened", kind: "textarea", required: true, rows: 3, hint: "Who you spoke to and what they said. Staff only." },
                ]}
                testId="emergency-note-form"
              />
            </SectionCard>
          ) : null}
          <SectionCard title="Timeline">
            <Timeline
              label="Case timeline"
              timeFormat="absolute"
              timeZone={tz}
              items={d.updates.map((u) => ({
                id: u.id,
                title: EMERGENCY_UPDATE_LABELS[u.kind],
                at: u.createdAt,
                actor: u.authorName ? { name: u.authorName } : null,
                note: u.body ? <span className="whitespace-pre-line">{u.body}</span> : null,
                tone: u.kind === "status" ? "info" : u.kind === "step" ? "success" : "neutral",
              }))}
            />
          </SectionCard>
        </div>

        <aside className="min-w-0 space-y-6" aria-label="Case details and contacts">
          <SectionCard
            title="Case"
            action={
              closed ? (
                <ActionButton action={workOnEmergencyCaseAction.bind(null, { id: c.id })} icon={<RotateCcw aria-hidden="true" />} confirm={{ title: `Reopen ${c.code}?`, confirmLabel: "Reopen" }} testId="emergency-reopen">
                  Reopen
                </ActionButton>
              ) : c.status === "open" ? (
                <ActionButton action={workOnEmergencyCaseAction.bind(null, { id: c.id })} icon={<Play aria-hidden="true" />} testId="emergency-start">
                  Start working
                </ActionButton>
              ) : null
            }
          >
            <div className="space-y-4 text-sm">
              <KeyValueList
                items={[
                  { label: "Country", value: d.countryName },
                  { label: "Place", value: c.place },
                  { label: "Employer abroad", value: c.employerName },
                  { label: "Who told us", value: c.reportedBy },
                  { label: "Owner", value: d.ownerName },
                  {
                    label: "Linked records",
                    value:
                      d.cv || d.mobilisation || d.helpRequest ? (
                        <span className="flex flex-col gap-1">
                          {d.cv ? (
                            <Link href={`/admin/cv-submissions/${d.cv.id}`} className={LINK}>
                              CV {d.cv.code}
                            </Link>
                          ) : null}
                          {d.mobilisation ? (
                            <Link href={`/admin/mobilisation/${d.mobilisation.id}`} className={LINK}>
                              Mobilisation {d.mobilisation.code}
                            </Link>
                          ) : null}
                          {d.helpRequest ? (
                            <Link href={`/admin/help-requests/${d.helpRequest.id}`} className={LINK}>
                              Help request {d.helpRequest.code}
                            </Link>
                          ) : null}
                        </span>
                      ) : null,
                  },
                ]}
                emptyText="Not recorded"
              />
              {!closed ? (
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <ActionDialog
                    title={`Edit ${c.code}`}
                    size="lg"
                    trigger={
                      <Button variant="outline" size="sm" className="min-h-11 md:min-h-8">
                        <Pencil aria-hidden="true" />
                        Edit details
                      </Button>
                    }
                  >
                    <ActionForm
                      action={editEmergencyCaseAction}
                      hidden={{ id: c.id }}
                      submitLabel="Save"
                      columns={2}
                      fields={[
                        { name: "kind", label: "What happened", kind: "select", required: true, options: EMERGENCY_CASE_KINDS.map((value) => ({ value, label: EMERGENCY_KIND_LABELS[value] })), defaultValue: c.kind, hint: "Changing the kind shows that kind's checklist; steps already done stay in the timeline." },
                        { name: "personName", label: "Worker's name", required: true, defaultValue: c.personName },
                        { name: "countryCode", label: "Country", kind: "search-select", optional: true, allowClear: true, options: countries, defaultValue: c.countryCode },
                        { name: "place", label: "City, hospital, police station or court", optional: true, defaultValue: c.place ?? "" },
                        { name: "employerName", label: "Employer abroad", optional: true, defaultValue: c.employerName ?? "" },
                        { name: "reportedBy", label: "Who told us", optional: true, defaultValue: c.reportedBy ?? "" },
                        { name: "ownerUserId", label: "Owner", kind: "search-select", optional: true, allowClear: true, options: staff, defaultValue: c.ownerUserId, wide: true },
                      ]}
                    />
                  </ActionDialog>
                  <ActionDialog
                    title={`Close ${c.code}`}
                    description="Write what happened in the end. The case and its timeline are kept."
                    trigger={
                      <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" data-testid="emergency-close">
                        <CheckCircle2 aria-hidden="true" />
                        Close the case
                      </Button>
                    }
                  >
                    <ActionForm action={closeEmergencyCaseAction} hidden={{ id: c.id }} submitLabel="Close the case" fields={[{ name: "outcome", label: "Outcome", kind: "textarea", required: true, rows: 3 }]} />
                  </ActionDialog>
                </div>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard title="Insurance" description="From the worker's policy on the CV or mobilisation page.">
            {d.insurer ? (
              <KeyValueList
                items={[
                  { label: "Insurer", value: d.insurer.name },
                  {
                    label: "Helpline",
                    value: d.insurer.helpline ? (
                      insurerHref ? (
                        <a href={insurerHref} className={LINK} {...(insurerHref.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                          {d.insurer.helpline}
                        </a>
                      ) : (
                        d.insurer.helpline
                      )
                    ) : null,
                  },
                ]}
                emptyText="Not recorded"
              />
            ) : (
              <p className="text-sm text-muted-foreground">No policy recorded for the linked worker. Check the policy copy with the family.</p>
            )}
          </SectionCard>

          <SectionCard title="Official contacts">
            <ul className="space-y-2 text-sm">
              {[BEFORE_YOU_FLY_SOURCES.madad, BEFORE_YOU_FLY_SOURCES.emigrate].map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex items-center gap-1`}>
                    {s.label}
                    <ExternalLink aria-hidden="true" className="size-3" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </SectionCard>
          <HelpNumbers contacts={d.contacts} id="emergency-help-numbers" />
        </aside>
      </div>
    </div>
  );
}
