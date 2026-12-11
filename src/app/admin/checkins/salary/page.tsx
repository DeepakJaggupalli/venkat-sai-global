import { MessageCircle, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { SalaryEmployerTable } from "@/components/admin/salary-checks/employer-table";
import { SalaryProblemRow } from "@/components/admin/salary-checks/salary-problem-row";
import { SalarySendRow, type SendBlocked } from "@/components/admin/salary-checks/send-row";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import type { SearchParams } from "@/lib/http";
import { requireStaff, staffCan, type StaffContext } from "@/modules/identity/authz";
import {
  countSalaryChecks,
  listSalaryChecksToSend,
  listSalaryProblems,
  listSentSalaryChecks,
  openHelpRequestsForCvs,
  recentMonthsForCvs,
  salaryByEmployer,
  salaryCheckSettings,
  salaryChecksOn,
  salaryEmployerName,
} from "@/modules/salary-checks/queries";
import { EMPLOYER_WINDOW_MONTHS, ROW_HISTORY_MONTHS, SALARY_TAB_LABELS, SALARY_TABS, salaryTabHref, type SalaryTab } from "@/modules/salary-checks/rules";
import { salaryListQuerySchema } from "@/modules/salary-checks/schemas";

export const metadata: Metadata = { title: "Salary checks" };

type ListTab = Exclude<SalaryTab, "employers">;

const EMPTY: Record<ListTab, { title: string; description: string }> = {
  problems: { title: "No salary problems", description: "When a worker says their salary came late, was not paid or was less, it shows here and on your home screen." },
  send: { title: "Nothing to send", description: "On the day set in Settings, every worker abroad gets a question about last month's salary. They appear here to send on WhatsApp." },
  waiting: { title: "No answers waiting", description: "Questions you sent that the worker has not answered yet are listed here. Months without an answer close after 35 days." },
  resolved: { title: "Nothing resolved yet", description: "Problems you resolve are listed here." },
};

/** The note above the To send list when its questions cannot be sent from here. */
const SEND_BLOCKED_NOTE: Record<SendBlocked, string> = {
  no_contact: "Only staff who can see contact details can send these questions on WhatsApp.",
  switched_off: "Sending is paused while salary checks are switched off: the worker's link does not open until they are switched on again.",
};

/** Why "Send on WhatsApp" is not offered, or null when it is (the send route is not found while switched off). */
function sendBlocked(ctx: StaffContext, on: boolean): SendBlocked | null {
  if (!on) return "switched_off";
  return staffCan(ctx, "candidates.view_contact") ? null : "no_contact";
}

/** The rows of one list tab, or null when it is empty. */
async function listBody(ctx: StaffContext, tab: ListTab, organizationId: string | undefined, blocked: SendBlocked | null): Promise<ReactNode> {
  if (tab === "send" || tab === "waiting") {
    const items = tab === "send" ? await listSalaryChecksToSend(ctx) : await listSentSalaryChecks(ctx);
    if (!items.length) return null;
    return (
      <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="salary-send-list">
        {items.map((item) => (
          <SalarySendRow key={item.id} item={item} blocked={blocked} />
        ))}
      </ul>
    );
  }
  const items = await listSalaryProblems(ctx, tab === "problems" ? "open" : "resolved", { organizationId });
  if (!items.length) return null;
  const cvIds = items.map((i) => i.cvSubmissionId);
  const [history, help] = await Promise.all([recentMonthsForCvs(ctx, cvIds, ROW_HISTORY_MONTHS), openHelpRequestsForCvs(ctx, cvIds)]);
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="salary-problem-list">
      {items.map((item) => (
        <SalaryProblemRow key={item.id} item={item} ctx={ctx} history={history.get(item.cvSubmissionId) ?? []} helpRequestId={help.get(item.cvSubmissionId) ?? null} />
      ))}
    </ul>
  );
}

/**
 * Monthly salary checks for workers abroad: problems to follow up (talk to the worker, then the employer, record the
 * outcome), questions to send on WhatsApp, questions sent and not answered yet, resolved problems, and counts per
 * employer. Reached from the Worker check-ins tab bar, the home tiles and the alerts (no menu item). While switched
 * off the page stays open so open problems can still be resolved; sending on WhatsApp is paused.
 */
export default async function SalaryChecksPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  const query = salaryListQuerySchema.parse(await searchParams);
  const [counts, settings, on] = await Promise.all([countSalaryChecks(ctx), salaryCheckSettings(), salaryChecksOn()]);
  const tab: SalaryTab = query.show ?? (counts.open ? "problems" : "send");
  const organizationId = tab === "problems" || tab === "resolved" ? query.org : undefined;
  const tabCounts: Partial<Record<SalaryTab, number>> = { problems: counts.open, send: counts.toSend, waiting: counts.sent };
  const blocked = sendBlocked(ctx, on);
  const [body, employerName] = await Promise.all([
    tab === "employers" ? salaryByEmployer(ctx, { months: EMPLOYER_WINDOW_MONTHS }).then((rows) => <SalaryEmployerTable ctx={ctx} rows={rows} />) : listBody(ctx, tab, organizationId, blocked),
    organizationId ? salaryEmployerName(ctx, organizationId) : null,
  ]);

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="ops.worker_checkins" />
      <FeatureOffNotice feature="ops.salary_checks" />
      <PageHeader
        title="Salary checks"
        description={`On day ${settings.day} of each month, workers abroad are asked whether they received last month's salary in full and on time. For a problem, talk to the worker first, then the employer, and record what you found.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Worker check-ins", href: "/admin/checkins" }, { label: "Salary checks" }]}
      />
      <LinkTabs label="Salary checks" activeHref={salaryTabHref(tab)} items={SALARY_TABS.map((t) => ({ href: salaryTabHref(t), label: SALARY_TAB_LABELS[t], count: tabCounts[t] }))} />
      {organizationId ? (
        <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="salary-employer-filter">
          <span className="text-muted-foreground">Employer:</span>
          <span className="font-medium text-foreground">{employerName ?? "No longer recorded"}</span>
          <Link href={salaryTabHref(tab)} className="font-medium text-navy underline underline-offset-4">
            Show all employers
          </Link>
        </p>
      ) : null}
      {tab === "send" && counts.toSend && blocked ? <p className="text-sm text-muted-foreground">{SEND_BLOCKED_NOTE[blocked]}</p> : null}
      {body ?? (tab === "employers" ? null : <EmptyState icon={tab === "send" || tab === "waiting" ? <MessageCircle /> : <Wallet />} title={EMPTY[tab].title} description={EMPTY[tab].description} />)}
    </div>
  );
}
