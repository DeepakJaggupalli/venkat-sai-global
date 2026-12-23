import { ClipboardList, FileSignature, FileText, Inbox, ListTodo, ShieldCheck, UserPlus } from "lucide-react";
import type { ReactNode } from "react";

import { GettingStarted, HowToUse, type DashboardAction } from "@/components/dashboard";
import type { FigureItem } from "@/components/employer/look/figure-strip";
import { portalLinkCheck } from "@/components/layout/portal-links";
import { PortalNoticesCard } from "@/components/notices/portal-notices-card";
import { PartnerHome } from "@/components/recruiter/new-look/partner-home";
import { RequirementCards } from "@/components/recruiter/new-look/requirement-cards";
import { SubmissionCards, toSubmissionCards } from "@/components/recruiter/new-look/submission-cards";
import { EmptyState } from "@/components/shared/empty-state";
import { guideFor } from "@/config/portal-guides";
import { logger } from "@/lib/logger";
import type { OrgContext } from "@/modules/identity/authz";
import type { ConductReminder } from "@/modules/partner-portal/conduct-reminder";
import { stagesForSubmissions } from "@/modules/partner-portal/tracker";
import { recruiterConductHref } from "@/modules/partner-trust/links";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { loadPartnerDashboard } from "../../_lib/dashboard";
import { canTakeSubmissions, expiringLicences, needsSetup, partnerSetupChecklist, submitCandidateHref, summarizeSettlements } from "../../_lib/dashboard-model";
import { AttentionNotices } from "./classic-home";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Partner Portal home, new look (partner.new_look). Same read model and permissions as the previous home
 * (loadPartnerDashboard: each block only with its permission and switch); links to switched-off pages are dropped.
 */
export async function NewPartnerHome({ ctx, timeZone, reminder, reminderCard }: { ctx: OrgContext<"recruitment_partner">; timeZone: string; reminder: ConductReminder | null; reminderCard: ReactNode }) {
  const can = (p: string) => ctx.permissions.has(p);
  const org = ctx.organization;
  const now = new Date();
  const [data, linkOn, trackerOn, countries, tradeIcons] = await Promise.all([
    loadPartnerDashboard(ctx, timeZone, now),
    portalLinkCheck(),
    featureOn("partner.submission_tracker"),
    countryOptions(),
    featureOn("partner.trade_icons"),
  ]);
  const countryName = new Map(countries.map((c) => [c.value, c.label]));
  const { assignments, submissions, interviews, documents, settlements, performance, overview, agreements, licences } = data;
  const stages = submissions?.recent.length
    ? await stagesForSubmissions(
        ctx,
        submissions.recent.map((s) => s.id),
      ).catch((error: unknown) => {
        logger.warn("Partner home stages failed", { error });
        return null;
      })
    : null;

  const verified = org.status === "verified";
  const canSubmit = can("partner.candidates.submit") && verified;
  const pendingReview = submissions ? (submissions.byStatus.submitted ?? 0) + (submissions.byStatus.under_review ?? 0) : null;
  const money = settlements ? summarizeSettlements(settlements.totals) : null;
  const pendingAgreement = agreements?.find((a) => a.status === "pending") ?? null;
  const activeAgreement = agreements?.find((a) => a.status === "active") ?? null;
  const submitHref = submitCandidateHref(assignments?.recent, assignments?.counts.open);
  const href = (path: string) => (linkOn(path) ? path : null);

  const figures: FigureItem[] = [];
  if (assignments) {
    const { open, overdue, dueThisWeek } = assignments.counts;
    const hint = overdue > 0 ? `${plural(overdue, "is", "are")} past the due date` : dueThisWeek > 0 ? `${dueThisWeek} due in the next 7 days` : undefined;
    figures.push({ key: "requirements", label: "Open requirements", value: open, hint, href: href("/recruiter/requirements"), attention: overdue > 0 });
  }
  if (submissions) figures.push({ key: "review", label: "Waiting for our review", value: pendingReview, href: href("/recruiter/submissions") });
  if (interviews) figures.push({ key: "interviews", label: "Upcoming interviews", value: interviews.upcoming, href: href("/recruiter/interviews") });
  if (documents) figures.push({ key: "documents", label: "Documents needed", value: documents.openItems, href: href("/recruiter/documents"), attention: documents.openItems > 0 });
  if (performance) figures.push({ key: "joined", label: "Candidates joined", value: performance.joined, href: href("/recruiter/performance") });
  if (money) {
    // One amount per currency, never added together.
    const hint = money.awaitingAmounts.length ? `${money.awaitingAmounts.join(" · ")} net` : undefined;
    figures.push({ key: "settlements", label: "Settlements awaiting payment", value: money.awaitingCount, hint, href: href("/recruiter/settlements") });
  }

  // The one next thing to do, in order of what blocks the agency most.
  let next: { text: string; action: DashboardAction } | null = null;
  if (pendingAgreement && can("partner.profile.manage")) {
    next = { text: `Read and accept partner agreement version ${pendingAgreement.version} to work on requirements.`, action: { label: "Accept the agreement", href: "/recruiter/profile#agreement", icon: FileSignature } };
  } else if (reminder && !reminder.acceptedAt) {
    next = { text: "Accept the code of conduct before your next submission. It takes a minute.", action: { label: "Code of conduct", href: recruiterConductHref(), icon: ShieldCheck } };
  } else if (documents && documents.candidates > 0 && linkOn("/recruiter/documents")) {
    next = { text: `${plural(documents.candidates, "candidate needs", "candidates need")} documents before travel.`, action: { label: "Upload documents", href: "/recruiter/documents", icon: FileText } };
  } else if (canSubmit && assignments && assignments.counts.open > 0) {
    next = { text: `${plural(assignments.counts.open, "requirement is", "requirements are")} open for your submissions.`, action: { label: "Submit a candidate", href: submitHref, icon: UserPlus } };
  }
  const actions: DashboardAction[] = [];
  const addAction = (a: DashboardAction) => {
    if (linkOn(a.href) && !actions.some((x) => x.href === a.href)) actions.push(a);
  };
  if (next) addAction(next.action);
  if (can("partner.requirements.view")) addAction({ label: "Requirements", href: "/recruiter/requirements", icon: ClipboardList });
  if (trackerOn && can("partner.submissions.view")) addAction({ label: "Submission tracker", href: "/recruiter/tracker", icon: ListTodo });
  else if (can("partner.submissions.view")) addAction({ label: "Submissions", href: "/recruiter/submissions", icon: Inbox });

  const checklist =
    can("partner.profile.manage") && overview
      ? partnerSetupChecklist({
          orgStatus: org.status,
          readinessIssueCodes: overview.readiness.issues.map((i) => i.code),
          agreementStatuses: (agreements ?? []).map((a) => a.status),
          memberCount: overview.memberCount,
          pendingInvites: overview.pendingInvitationCount,
          submissionsMade: submissions ? Object.entries(submissions.byStatus).reduce((n, [status, count]) => (status === "withdrawn" ? n : n + count), 0) : 0,
          canManageTeam: can("partner.team.manage"),
          canSubmit: can("partner.candidates.submit"),
        })
      : null;

  return (
    <PartnerHome
      name={ctx.user.displayName}
      roleName={ctx.role.name}
      orgName={org.name}
      orgStatus={org.status}
      agreement={activeAgreement ? "active" : pendingAgreement ? "pending" : null}
      timeZone={timeZone}
      actions={actions}
      nextStep={next?.text ?? null}
      figures={figures}
      attention={
        <AttentionNotices
          orgStatus={org.status}
          canManageProfile={can("partner.profile.manage")}
          pendingAgreementVersion={pendingAgreement?.version ?? null}
          expiring={licences ? expiringLicences(licences, now) : []}
          documentsCandidates={documents?.candidates ?? 0}
          disputed={money?.disputedCount ?? 0}
        />
      }
      reminder={reminderCard}
      notices={<PortalNoticesCard audience="recruiter" locale="en" timeZone={timeZone} />}
      setup={checklist && needsSetup(checklist) ? <GettingStarted items={checklist} title="Set up your agency" description="Finish these steps to receive requirements and get paid for placements." /> : null}
      guide={linkOn("/recruiter/help") ? <HowToUse portal="recruiter" steps={guideFor("recruiter", ctx.permissions).quickSteps.filter((step) => linkOn(step.href))} /> : null}
      requirements={
        assignments
          ? {
              viewAllHref: "/recruiter/requirements",
              content: (
                <RequirementCards
                  items={assignments.recent}
                  label="Open requirements"
                  now={now}
                  tradeIcons={tradeIcons}
                  place={(a) => {
                    const cc = a.job?.countryCode ?? a.requirement?.countryCode;
                    return [a.job?.city ?? a.requirement?.locations, cc ? (countryName.get(cc) ?? cc) : null].filter(Boolean).join(", ") || null;
                  }}
                  canSubmit={(a) => canSubmit && canTakeSubmissions(a)}
                  empty={
                    <EmptyState
                      icon={<ClipboardList aria-hidden="true" />}
                      title="No open requirements"
                      description={verified ? "We will notify you when Venkat Sai assigns a requirement to your agency." : "Requirements are assigned once your agency is verified."}
                      primaryAction={can("partner.profile.manage") && !verified ? { label: "Finish verification", href: "/recruiter/profile/verification" } : undefined}
                    />
                  }
                />
              ),
            }
          : null
      }
      submissions={
        submissions
          ? {
              viewAllHref: "/recruiter/submissions",
              trackerHref: trackerOn ? "/recruiter/tracker" : null,
              content: (
                <SubmissionCards
                  items={toSubmissionCards(submissions.recent, stages)}
                  timeZone={timeZone}
                  label="Latest submissions"
                  empty={
                    <EmptyState
                      icon={<Inbox aria-hidden="true" />}
                      title="No submissions yet"
                      description="Submit consenting candidates from an open requirement."
                      primaryAction={can("partner.candidates.submit") ? { label: "Submit a candidate", href: submitHref } : undefined}
                    />
                  }
                />
              ),
            }
          : null
      }
    />
  );
}
