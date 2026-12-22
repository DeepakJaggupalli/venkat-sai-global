import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { humanize } from "@/lib/format";
import type { CandidateView } from "@/modules/candidates/types";
import { getProfileFlagPair } from "@/modules/duplicates/queries";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

import { staffTimeZone } from "../../../pipeline/_shared/server";

export const metadata: Metadata = { title: "Compare profiles" };

const LINK = "font-medium text-navy underline underline-offset-4";

function given(value: ReactNode): ReactNode {
  return value === null || value === undefined || value === "" ? <span className="text-muted-foreground">Not given</span> : value;
}

function contact(view: CandidateView, field: "phone" | "email"): ReactNode {
  if (view.contact.state === "hidden") return <span className="text-muted-foreground">Hidden</span>;
  return given(view.contact[field]);
}

function experience(months: number | null): string | null {
  if (months === null) return null;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? `${years} year${years === 1 ? "" : "s"}` : null, rest ? `${rest} month${rest === 1 ? "" : "s"}` : null].filter(Boolean).join(" ") || "Less than a month";
}

/**
 * A People Portal duplicate flag with both profiles side by side (candidates.manage, ops.duplicate_profiles). Accounts
 * are never merged (each has its own sign-in, sessions and consents): the decision is recorded with Resolve on the
 * candidate's page. Contact details show as the candidate page shows them (masked unless revealed there, logged).
 */
export default async function CompareProfilesPage({ params }: { params: Promise<{ flagId: string }> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("ops.duplicate_profiles");
  const { flagId } = await params;
  const pair = await getProfileFlagPair(ctx, flagId);
  if (!pair) notFound();
  const { flag, a, b } = pair;
  const tz = staffTimeZone(ctx);
  const rows: { label: string; a: ReactNode; b: ReactNode }[] = [
    { label: "Name", a: a.name.full ?? a.name.display, b: b.name.full ?? b.name.display },
    { label: "Phone", a: contact(a, "phone"), b: contact(b, "phone") },
    { label: "Email", a: contact(a, "email"), b: contact(b, "email") },
    { label: "Current job", a: given(a.currentJobTitle ?? a.headline), b: given(b.currentJobTitle ?? b.headline) },
    { label: "Experience", a: given(experience(a.totalExperienceMonths)), b: given(experience(b.totalExperienceMonths)) },
    { label: "Location", a: given([a.location.city, a.location.countryName].filter(Boolean).join(", ")), b: given([b.location.city, b.location.countryName].filter(Boolean).join(", ")) },
    { label: "Passport", a: given(a.passportStatus ? humanize(a.passportStatus) : null), b: given(b.passportStatus ? humanize(b.passportStatus) : null) },
    { label: "Verification", a: humanize(a.verificationLevel), b: humanize(b.verificationLevel) },
    { label: "Skills", a: a.skills.length, b: b.skills.length },
    { label: "Documents", a: a.documents.length, b: b.documents.length },
    { label: "Came from", a: given(a.internal ? humanize(a.internal.source) : null), b: given(b.internal ? humanize(b.internal.source) : null) },
    {
      label: "Profile created",
      a: a.internal ? <DateText value={a.internal.createdAt} timeZone={tz} /> : given(null),
      b: b.internal ? <DateText value={b.internal.createdAt} timeZone={tz} /> : given(null),
    },
    { label: "Last active", a: a.lastActiveAt ? <DateText value={a.lastActiveAt} timeZone={tz} /> : given(null), b: b.lastActiveAt ? <DateText value={b.lastActiveAt} timeZone={tz} /> : given(null) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compare profiles"
        description="Two People Portal profiles flagged as a possible duplicate. Accounts are never combined here: each person keeps their own sign-in and consents."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Candidates", href: "/admin/candidates" }, { label: "Compare profiles" }]}
        status={
          <StatusBadge tone={flag.status === "open" ? "warning" : "neutral"} size="sm">
            {humanize(flag.status)}
          </StatusBadge>
        }
        meta={
          <span className="text-sm text-muted-foreground">
            Matched on {flag.matchedOn.map(humanize).join(", ")}
            {flag.score !== null ? ` · score ${flag.score}` : ""} · flagged <DateText value={flag.createdAt} timeZone={tz} />
          </span>
        }
      />

      {flag.status === "open" ? (
        <Callout tone="info" title="Record the decision">
          Resolve this flag on{" "}
          <Link href={`/admin/candidates/${a.candidateId}`} className={LINK}>
            {a.name.display}&apos;s page
          </Link>{" "}
          (Duplicate flags).
        </Callout>
      ) : flag.resolutionNotes ? (
        <Callout tone="info" title="Resolution notes">
          {flag.resolutionNotes}
        </Callout>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[36rem] text-left text-sm" data-testid="profile-compare-table">
          <caption className="sr-only">Two flagged profiles side by side</caption>
          <thead className="bg-surface-subtle">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium text-muted-foreground">
                Field
              </th>
              {[a, b].map((view) => (
                <th key={view.candidateId} scope="col" className="px-4 py-3 font-semibold text-foreground">
                  <Link href={`/admin/candidates/${view.candidateId}`} className="underline-offset-4 hover:underline">
                    {view.name.display}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t border-border align-top">
                <th scope="row" className="px-4 py-3 font-medium text-muted-foreground">
                  {row.label}
                </th>
                <td className="px-4 py-3 break-words text-foreground">{row.a}</td>
                <td className="px-4 py-3 break-words text-foreground">{row.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
