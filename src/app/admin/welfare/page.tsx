import { HeartPulse } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PolicyStateBadge } from "@/components/admin/worker-welfare/policy-parts";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { humanize } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { INSURANCE_SCHEME_LABELS, PDOT_STATUS_LABELS, PDOT_STATUS_TONE } from "@/modules/worker-welfare/labels";
import { businessToday, listWelfare, welfareWarningDays, type WelfareListItem } from "@/modules/worker-welfare/queries";
import { daysBetween, policyState, WELFARE_FEATURE, WELFARE_PATH, WELFARE_PERMISSION } from "@/modules/worker-welfare/rules";
import { WELFARE_VIEWS, welfareViewParamSchema, type WelfareView } from "@/modules/worker-welfare/schemas";

export const metadata: Metadata = { title: "Insurance and PDOT" };

const VIEW_LABELS: Record<WelfareView, string> = { ending: "Policies ending", missing: "No policy yet", pdot: "PDOT pending" };

const EMPTY: Record<WelfareView, { title: string; description: string }> = {
  ending: { title: "No policy ends soon", description: "Policies that end within the days set in Settings, or ended in the last 30 days, appear here." },
  missing: { title: "Every traveller has a policy recorded", description: "CVs at Ticket or Departed and placements from emigration clearance to arrival without a policy number appear here." },
  pdot: { title: "No PDOT pending", description: "Workers between selection and travel whose PDOT is not attended or marked not needed appear here." },
};

const TRACK_LABELS = { cv: "Website CV", placement: "Placement" } as const;

/**
 * Insurance and PDOT for workers going abroad: policies ending soon (or just ended), travellers with no policy
 * number, and PDOT still pending. Rows link to the CV or mobilisation page where the details are saved.
 */
export default async function WelfarePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(WELFARE_PERMISSION);
  await requireFeature(WELFARE_FEATURE);
  const params = await searchParams;
  const parsed = welfareViewParamSchema.safeParse(sp(params, "view"));
  const view: WelfareView = parsed.success ? parsed.data : "ending";
  const warningDays = await welfareWarningDays();
  const today = businessToday();
  const lists = await Promise.all(WELFARE_VIEWS.map((v) => listWelfare(ctx, v, today, warningDays)));
  const counts = Object.fromEntries(WELFARE_VIEWS.map((v, i) => [v, lists[i]!.length])) as Record<WelfareView, number>;
  const items = lists[WELFARE_VIEWS.indexOf(view)]!;
  const cvsHidden = !staffCan(ctx, "candidates.view");

  const policyCell = (r: WelfareListItem) => {
    if (!r.scheme && !r.policyEndsOn) return <span className="text-muted-foreground">Not recorded</span>;
    const left = r.policyEndsOn ? daysBetween(today, r.policyEndsOn) : null;
    return (
      <span className="space-y-1">
        <span className="block">{[r.scheme ? INSURANCE_SCHEME_LABELS[r.scheme] : null, r.insurerName].filter(Boolean).join(" · ")}</span>
        {r.policyEndsOn ? (
          <span className="flex flex-wrap items-center gap-2">
            <span>
              Ends <DateText value={r.policyEndsOn} dateOnly />
              {left !== null ? (left < 0 ? ` (${-left} days ago)` : ` (in ${left} days)`) : ""}
            </span>
            <PolicyStateBadge state={policyState({ policyNumber: null, policyEndsOn: r.policyEndsOn }, today, warningDays)} />
          </span>
        ) : null}
      </span>
    );
  };

  const pdotCell = (r: WelfareListItem) => {
    if (r.track === "placement") return <span className="text-muted-foreground">On the mobilisation page</span>;
    if (!r.pdotStatus) return <span className="text-muted-foreground">Not recorded</span>;
    return (
      <span className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={PDOT_STATUS_TONE[r.pdotStatus]} size="sm">
          {PDOT_STATUS_LABELS[r.pdotStatus]}
        </StatusBadge>
        {r.pdotOn ? <DateText value={r.pdotOn} dateOnly /> : null}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Insurance and PDOT"
        description={`Insurance policies of workers going abroad (PBBY for ECR passport holders, or another policy) and PDOT (Pre-Departure Orientation Training). A policy counts as ending soon within ${warningDays} days of its end (Settings, Worker welfare). Save the details on the CV or mobilisation page.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Insurance and PDOT" }]}
      />
      <LinkTabs label="Insurance and PDOT lists" activeHref={`${WELFARE_PATH}?view=${view}`} items={WELFARE_VIEWS.map((v) => ({ href: `${WELFARE_PATH}?view=${v}`, label: VIEW_LABELS[v], count: counts[v] }))} />
      {cvsHidden ? <p className="text-sm text-muted-foreground">Website CVs are not listed: viewing CVs needs the candidates permission.</p> : null}
      {items.length ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[44rem] text-left text-sm" data-testid="welfare-list">
            <caption className="sr-only">{VIEW_LABELS[view]}</caption>
            <thead className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Worker
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Stage
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Policy
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  PDOT
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((r) => (
                <tr key={`${r.track}:${r.id}`} className="align-top">
                  <td className="px-4 py-3">
                    <Link href={r.href} className="font-medium text-foreground underline-offset-4 hover:underline">
                      {r.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      <span className="font-mono">{r.code}</span> · {TRACK_LABELS[r.track]}
                      {r.countryName ? ` · ${r.countryName}` : ""}
                    </span>
                  </td>
                  <td className="px-4 py-3">{humanize(r.stage)}</td>
                  <td className="px-4 py-3">{policyCell(r)}</td>
                  <td className="px-4 py-3">{pdotCell(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={<HeartPulse />} title={EMPTY[view].title} description={EMPTY[view].description} />
      )}
    </div>
  );
}
