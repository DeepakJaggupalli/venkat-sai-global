import { FileWarning } from "lucide-react";
import type { Metadata } from "next";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { ContractProblemRow } from "@/components/admin/contract-checks/contract-problem-row";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { sp, type SearchParams } from "@/lib/http";
import { CONTRACT_PROBLEMS_PATH } from "@/modules/contract-checks/rules";
import { countOpenContractChecks, listContractProblems } from "@/modules/contract-checks/service";
import { requireStaff } from "@/modules/identity/authz";

export const metadata: Metadata = { title: "Contract problems" };

const RESOLVED_HREF = `${CONTRACT_PROBLEMS_PATH}?show=resolved`;

/**
 * Workers abroad who said their job or pay is not the same as their contract (or were not sure), from their check-in,
 * the People Portal, or a call. Staff talk to the worker, then the employer or agency, and record what they found.
 */
export default async function ContractProblemsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  const show = sp(await searchParams, "show") === "resolved" ? "resolved" : "open";
  const [items, open] = await Promise.all([listContractProblems(ctx, show), countOpenContractChecks(ctx)]);

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="ops.worker_checkins" />
      <FeatureOffNotice feature="ops.contract_checks" />
      <PageHeader
        title="Contract problems"
        description="Workers who said their job or pay is not the same as their contract, or were not sure. Talk to the worker first, then the employer or agency. Record what you found when you are done."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Worker check-ins", href: "/admin/checkins" }, { label: "Contract problems" }]}
      />
      <LinkTabs
        label="Contract problems"
        activeHref={show === "resolved" ? RESOLVED_HREF : CONTRACT_PROBLEMS_PATH}
        items={[
          { href: CONTRACT_PROBLEMS_PATH, label: "Open", count: open },
          { href: RESOLVED_HREF, label: "Resolved" },
        ]}
      />
      {items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="contract-problem-list">
          {items.map((item) => (
            <ContractProblemRow key={item.id} item={item} ctx={ctx} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<FileWarning />}
          title="No contract problems"
          description={show === "open" ? "When a worker says the job or pay is different from the contract, or is not sure, it shows here and on your home screen." : "Problems you resolve are listed here."}
        />
      )}
    </div>
  );
}
