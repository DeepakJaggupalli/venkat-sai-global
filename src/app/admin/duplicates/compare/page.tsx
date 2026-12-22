import { Split } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CompareTable } from "@/components/admin/duplicates/compare-table";
import { MatchBadges } from "@/components/admin/duplicates/match-badges";
import { MergeDialog } from "@/components/admin/duplicates/merge-dialog";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { formatDate } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/http";
import { dismissPairAction } from "@/modules/duplicates/actions";
import { getPair } from "@/modules/duplicates/queries";
import { DUPLICATE_MERGES_PATH, DUPLICATES_PATH } from "@/modules/duplicates/rules";
import { requireStaff } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { ReasonDialog } from "../../pipeline/_shared/reason-dialog";
import { staffTimeZone } from "../../pipeline/_shared/server";

export const metadata: Metadata = { title: "Compare CVs" };

const LINK = "font-medium text-navy underline underline-offset-4";

/**
 * Two CVs side by side (`?a=&b=`; candidates.manage, ops.duplicate_finder). Full phone and email only with
 * candidates.view_contact (the view is logged), passport last 4 only with candidates.view_documents. Keep apart
 * records the pair as "not the same person"; Merge (ops.duplicate_merge) asks which CV to keep.
 */
export default async function CompareCvsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("ops.duplicate_finder");
  const raw = await searchParams;
  const pair = await getPair(ctx, sp(raw, "a") ?? "", sp(raw, "b") ?? "");
  if (!pair) notFound();
  const [on, undoDays] = await Promise.all([enabledFeatures(), getSetting("duplicates.undo_days")]);
  const { a, b } = pair;
  const bothLive = !pair.mergedInto.a && !pair.mergedInto.b;
  const canMerge = on.has("ops.duplicate_merge") && bothLive && pair.matched.length > 0;
  const canDismiss = bothLive && !pair.dismissed;
  const tz = staffTimeZone(ctx);
  const older = a.createdAt.getTime() <= b.createdAt.getTime() ? a : b;
  const choice = (cv: typeof a) => ({ id: cv.id, code: cv.code, name: cv.name, received: formatDate(cv.createdAt, { timeZone: tz }) });

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Compare ${a.code} and ${b.code}`}
        description="Check the two CVs field by field before you keep them apart or merge them."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Duplicate CVs", href: DUPLICATES_PATH }, { label: "Compare" }]}
        meta={<MatchBadges matched={pair.matched} />}
        actions={
          canMerge || canDismiss ? (
            <div className="flex flex-wrap gap-2">
              {canDismiss ? (
                <ReasonDialog
                  action={dismissPairAction}
                  hidden={{ aId: a.id, bId: b.id }}
                  triggerLabel="Keep apart"
                  icon={<Split aria-hidden="true" />}
                  title="Keep these two CVs apart?"
                  description="They are not the same person. The pair will not be offered again in Duplicate CVs or on the CV pages."
                  confirmLabel="Keep apart"
                  reasonLabel="Why they are different people"
                  reasonRequired={false}
                  onSuccessHref={DUPLICATES_PATH}
                  testId="dismiss-pair"
                />
              ) : null}
              {canMerge ? <MergeDialog a={choice(a)} b={choice(b)} defaultKeptId={older.id} undoDays={undoDays} /> : null}
            </div>
          ) : undefined
        }
      />

      {pair.mergedInto.a || pair.mergedInto.b ? (
        <Callout tone="info" title="Already merged">
          {[
            pair.mergedInto.a ? `${a.code} was merged into ${pair.mergedInto.a.code}.` : null,
            pair.mergedInto.b ? `${b.code} was merged into ${pair.mergedInto.b.code}.` : null,
          ]
            .filter(Boolean)
            .join(" ")}{" "}
          To reverse a merge, use{" "}
          <Link href={DUPLICATE_MERGES_PATH} className={LINK}>
            the merge history
          </Link>
          .
        </Callout>
      ) : null}
      {pair.dismissed ? (
        <Callout tone="info" title="Kept apart">
          Staff marked these two CVs as different people.
        </Callout>
      ) : null}
      {bothLive && !pair.matched.length ? (
        <Callout tone="info" title="Nothing in common now">
          These CVs no longer share a phone number, an email or a passport, so they cannot be merged.
        </Callout>
      ) : null}
      {bothLive && pair.matched.length > 0 && !on.has("ops.duplicate_merge") ? (
        <Callout tone="info" title="Merging is switched off">
          You can compare and keep CVs apart. Merging is switched off in Modules.
        </Callout>
      ) : null}

      <CompareTable pair={pair} />

      <p className="text-sm text-muted-foreground">
        A merge keeps one CV as it is (name, phone, stage, stage history and remarks). Blank fields on it take the other CV&apos;s values, the other CV&apos;s remarks are added
        under &quot;Merged from&quot;, and its linked records move across, except records that would clash with one the kept CV already has. The other CV is hidden from the lists, never deleted, and its
        status page tells the candidate which reference to use.
      </p>
    </div>
  );
}
