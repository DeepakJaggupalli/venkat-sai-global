import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { InterviewScoresCard } from "@/components/employer/interview-scores-card";
import { FigureStrip } from "@/components/employer/look/figure-strip";
import { LookSection } from "@/components/employer/look/look-section";
import { SpecRows } from "@/components/employer/look/spec-rows";
import { RequirementStatusBadge } from "@/components/employer/requirement-status-badge";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { Flag } from "@/components/public/flag";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { FileList } from "@/components/shared/file-list";
import { KeyValueList } from "@/components/shared/key-value-list";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { env } from "@/lib/env";
import { orgCan, requireOrgMember } from "@/modules/identity/authz";
import {
  REQUIREMENT_BENEFIT_OPTIONS,
  REQUIREMENT_EMPLOYER_CANCELLABLE,
  REQUIREMENT_INTERVIEW_METHOD_LABELS,
  REQUIREMENT_KIND_LABELS,
  REQUIREMENT_STATUS_LABELS,
  REQUIREMENT_URGENCY_LABELS,
} from "@/modules/operations/constants";
import { getOrgRequirement } from "@/modules/operations/queries";
import { employerKindOf } from "@/modules/organizations/employer-kind";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { loadEntityTimeline } from "../../jobs/_lib/timeline";
import { ClassicRequirementCards } from "../_components/classic-requirement-cards";
import { RequirementActions } from "../_components/requirement-actions";
import { TradeLines } from "../_components/trade-lines";
import { loadRequirementAttachments, loadRequirementSubmitBlock } from "../_lib/form-data";
import { getAccountManagerName } from "../_lib/queries";

export const metadata: Metadata = { title: "Workforce requirement" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statusLabel = (s: unknown) => (typeof s === "string" ? (REQUIREMENT_STATUS_LABELS[s as keyof typeof REQUIREMENT_STATUS_LABELS] ?? s) : null);
const DECISION_TITLES: Record<string, string> = { approved: "Approved by Venkat Sai", rejected: "Not accepted by Venkat Sai", changes_requested: "Changes requested by Venkat Sai" };
const benefitLabel = (b: string) => REQUIREMENT_BENEFIT_OPTIONS.find((o) => o.value === b)?.label ?? b;
const provided = (v: boolean) => (v ? "Provided" : "Not provided");

export default async function EmployerRequirementDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireOrgMember("employer", "employer.requirements.manage");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const r = await getOrgRequirement(ctx, id);
  if (!r) notFound();
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const canViewJobs = orgCan(ctx, "employer.jobs.view");
  const isDraft = r.status === "draft";

  const [events, attachments, contactName, submitBlockedReason, countries, guidedForm, newLook] = await Promise.all([
    loadEntityTimeline({
      organizationId: ctx.organization.id,
      entityType: "requirement_request",
      entityId: r.id,
      actions: ["requirement.created", "requirement.submitted", "requirement.updated", "requirement.approval_decided", "requirement.status_changed", "requirement.cancelled"],
      metadataKeys: ["to", "reason", "decision", "asDraft"],
    }),
    loadRequirementAttachments(ctx, r.attachmentFileIds),
    getAccountManagerName(ctx),
    isDraft ? loadRequirementSubmitBlock(ctx) : Promise.resolve(null),
    r.countryCode ? countryOptions() : Promise.resolve([]),
    isDraft ? featureOn("employer.guided_requirement") : Promise.resolve(false),
    featureOn("employer.new_look"),
  ]);

  const timeline: TimelineItem[] = events.map((e) => {
    const m = e.metadata;
    const reason = typeof m.reason === "string" && m.reason ? m.reason : null;
    let title = "Updated";
    let tone: TimelineItem["tone"];
    switch (e.action) {
      case "requirement.created":
        title = m.asDraft ? "Draft created" : "Created";
        break;
      case "requirement.submitted":
        title = "Submitted to Venkat Sai";
        tone = "info";
        break;
      case "requirement.updated":
        title = "Details updated";
        break;
      case "requirement.approval_decided":
        title = DECISION_TITLES[String(m.decision)] ?? "Reviewed by Venkat Sai";
        tone = m.decision === "approved" ? "success" : m.decision === "rejected" ? "danger" : "warning";
        break;
      case "requirement.status_changed":
        title = `Status changed to ${statusLabel(m.to) ?? "a new status"}`;
        tone = m.to === "filled" ? "success" : m.to === "on_hold" ? "warning" : "brand";
        break;
      case "requirement.cancelled":
        title = "Cancelled";
        tone = "neutral";
        break;
    }
    return {
      id: e.id,
      title,
      at: e.at,
      actor: e.byVenkatSai ? { name: "Venkat Sai" } : e.actorName ? { name: e.actorName } : null,
      note: reason ?? undefined,
      tone,
    };
  });

  const linkedJobs = r.lines.filter((l) => l.jobId);
  const filled = r.lines.reduce((sum, l) => sum + (l.filledCount ?? 0), 0);
  const countryName = r.countryCode ? (countries.find((c) => c.value === r.countryCode)?.label ?? r.countryCode) : null;
  const place = countryName ? (
    <span className="inline-flex items-center gap-2">
      <Flag code={r.countryCode} />
      {countryName}
    </span>
  ) : null;

  return (
    <div className="space-y-8">
      <PortalBreadcrumb items={[{ label: employerKindOf(ctx.organization) === "travel_agency" ? "Manpower requirements" : "Workforce requirements", href: "/employer/requirements" }, { label: r.title }]} />
      <PageHeader
        title={r.title}
        eyebrow={r.code}
        status={<RequirementStatusBadge status={r.status} size="md" />}
        backLink={{ href: "/employer/requirements", label: "Back to requirements" }}
        meta={
          <span className="text-sm text-muted-foreground">
            {REQUIREMENT_KIND_LABELS[r.kind]}
            {newLook ? null : ` · ${r.totalPositions} position${r.totalPositions === 1 ? "" : "s"}`} · {REQUIREMENT_URGENCY_LABELS[r.urgency]} urgency
          </span>
        }
      />

      <RequirementActions
        requirementId={r.id}
        isDraft={isDraft}
        cancellable={REQUIREMENT_EMPLOYER_CANCELLABLE.includes(r.status)}
        submitBlockedReason={submitBlockedReason}
        guidedForm={guidedForm}
      />

      {r.statusReason && ["draft", "on_hold", "cancelled", "closed"].includes(r.status) ? (
        <Callout tone={r.status === "draft" || r.status === "on_hold" ? "warning" : "neutral"} title={r.status === "draft" ? "Venkat Sai asked for changes" : `Note from Venkat Sai (${statusLabel(r.status)})`}>
          {r.statusReason}
        </Callout>
      ) : null}
      {r.status === "submitted" || r.status === "under_review" ? (
        <Callout tone="info" title="With Venkat Sai for review">
          We will confirm the requirement and next steps. You will be notified of every status change.
        </Callout>
      ) : null}

      {/* Switch employer.new_look: figures and spec-sheet sections, or (off) the previous cards. */}
      {newLook ? (
        <FigureStrip
          label="Requirement at a glance"
          items={[
            { key: "workers", label: "Workers needed", value: r.totalPositions },
            { key: "filled", label: "Filled", value: `${filled} of ${r.totalPositions}` },
            { key: "trades", label: "Trades", value: r.lines.length },
            { key: "joining", label: "Joining by", value: r.joiningBy ? <DateText value={r.joiningBy} dateOnly /> : null },
            { key: "country", label: "Country", value: r.countryCode, hint: countryName ?? undefined },
          ]}
        />
      ) : null}

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="min-w-0 space-y-8 lg:col-span-2">
          {newLook ? (
            <>
              <LookSection id="trades" title="Trades and pay" description="Each salary is shown in its own currency.">
                <TradeLines lines={r.lines} canViewJobs={canViewJobs} />
              </LookSection>

              <LookSection id="conditions" title="Work and conditions">
                <SpecRows
                  rows={[
                    { key: "country", label: "Country of work", value: place },
                    { key: "sites", label: "Cities or work sites", value: r.locations },
                    { key: "contract", label: "Contract length", value: r.contractDurationMonths ? `${r.contractDurationMonths} ${r.contractDurationMonths === 1 ? "month" : "months"}` : null },
                    { key: "hours", label: "Working hours", value: r.workingHours },
                    { key: "accommodation", label: "Accommodation", value: provided(r.accommodationProvided) },
                    { key: "food", label: "Food", value: provided(r.foodProvided) },
                    { key: "transport", label: "Transport", value: provided(r.transportProvided) },
                    { key: "benefits", label: "Benefits", value: r.benefits.length ? r.benefits.map(benefitLabel).join(", ") : null },
                    { key: "languages", label: "Languages", value: r.languageRequirements },
                  ]}
                />
              </LookSection>

              <LookSection id="selection" title="Selection and documents">
                <SpecRows
                  rows={[
                    { key: "interview", label: "Interview", value: r.interviewMethod ? REQUIREMENT_INTERVIEW_METHOD_LABELS[r.interviewMethod] : null, hint: r.interviewDetails ?? undefined },
                    { key: "test", label: "Trade test", value: r.assessmentRequired ? "Required" : "Not required", hint: r.assessmentRequired ? (r.assessmentDetails ?? undefined) : undefined },
                    { key: "documents", label: "Documents candidates need", value: r.documentationRequirements ? <span className="whitespace-pre-line">{r.documentationRequirements}</span> : null },
                  ]}
                />
                {r.description ? (
                  <div className="space-y-1 rounded-2xl bg-surface-subtle p-4 sm:p-5">
                    <h3 className="text-sm font-medium text-muted-foreground">Description</h3>
                    <p className="text-sm whitespace-pre-line text-foreground">{r.description}</p>
                  </div>
                ) : null}
              </LookSection>
            </>
          ) : (
            <ClassicRequirementCards requirement={r} canViewJobs={canViewJobs} />
          )}

          <InterviewScoresCard ctx={ctx} requirementId={r.id} timeZone={timeZone} />

          {attachments.length ? (
            <SectionCard title="Attachments">
              <FileList label="Requirement attachments" files={attachments.map((f) => ({ id: f.id, name: f.name, size: f.size ?? undefined, mimeType: f.mimeType, href: f.url }))} />
            </SectionCard>
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          <SectionCard title="Summary">
            <KeyValueList
              items={[
                { label: "Status", value: <RequirementStatusBadge status={r.status} /> },
                { label: "Your Venkat Sai contact", value: contactName ?? "The Venkat Sai recruitment team", hint: "Message us from Messages for questions about this requirement." },
                ...(newLook ? [] : [{ label: "Positions filled", value: `${filled} of ${r.totalPositions}` }]),
                { label: "Linked jobs", value: linkedJobs.length || null },
                { label: "Submitted", value: r.submittedAt ? <DateText value={r.submittedAt} timeZone={timeZone} /> : null },
                { label: "Approved", value: r.approvedAt ? <DateText value={r.approvedAt} timeZone={timeZone} /> : null },
                { label: "Quotation", value: r.quotedFeeMinor !== null && r.quotedFeeCurrency ? <MoneyText amountMinor={r.quotedFeeMinor} currency={r.quotedFeeCurrency} /> : null },
                { label: "Contact person", value: [r.contactName, r.contactDesignation].filter(Boolean).join(", ") || null },
              ]}
              emptyText="Not yet"
            />
          </SectionCard>
          <SectionCard title="Status timeline">
            <Timeline items={timeline} timeZone={timeZone} label="Requirement history" emptyTitle="No history yet" />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
