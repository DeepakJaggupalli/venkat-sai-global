import { Diff, Equal, PlusCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { humanize } from "@/lib/format";
import type { ComparePair, LinkedCount } from "@/modules/duplicates/queries";
import { sameValue } from "@/modules/duplicates/rules";
import { CV_SUBMISSION_STATUS_LABELS, CV_SUBMISSION_STATUS_TONE } from "@/modules/operations/cv-submission-schemas";
import type { CvSubmissionDetail } from "@/modules/operations/cv-submissions";

type Verdict = "same" | "different" | "one" | "none" | "skip";

type Row = { label: string; a: ReactNode; b: ReactNode; verdict: Verdict };

function blank(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

/** Same / different / only one has it, from comparable values (not from what is displayed). */
function verdictOf(a: unknown, b: unknown): Verdict {
  if (blank(a) && blank(b)) return "none";
  if (blank(a) || blank(b)) return "one";
  return sameValue(a, b) ? "same" : "different";
}

const VERDICT = {
  same: { label: "Same", Icon: Equal, className: "text-success-strong" },
  different: { label: "Different", Icon: Diff, className: "text-warning-strong" },
  one: { label: "Only one has it", Icon: PlusCircle, className: "text-info" },
} as const;

/** Phone, email and passport: "same" exactly when the stored values matched; otherwise from presence only. */
function byPresence(same: boolean, hasA: boolean, hasB: boolean): Verdict {
  if (same) return "same";
  if (hasA && hasB) return "different";
  return hasA || hasB ? "one" : "none";
}

function VerdictCell({ verdict }: { verdict: Verdict }) {
  if (verdict === "none") return <span className="text-muted-foreground">Neither has it</span>;
  if (verdict === "skip") return <span className="text-muted-foreground">Not compared</span>;
  const { label, Icon, className } = VERDICT[verdict];
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium ${className}`}>
      <Icon aria-hidden="true" className="size-4" />
      {label}
    </span>
  );
}

function text(value: string | number | null | undefined): ReactNode {
  return blank(value) ? <span className="text-muted-foreground">Not given</span> : value;
}

function linkedList(items: LinkedCount[]): ReactNode {
  if (!items.length) return <span className="text-muted-foreground">None</span>;
  return (
    <ul className="space-y-0.5">
      {items.map((i) => (
        <li key={i.key}>
          {i.label}: {i.count}
        </li>
      ))}
    </ul>
  );
}

function experience(cv: CvSubmissionDetail): string | null {
  if (cv.experienceYears === null) return null;
  const parts = [cv.experienceAbroadYears !== null ? `${cv.experienceAbroadYears} abroad` : null, cv.experienceIndiaYears !== null ? `${cv.experienceIndiaYears} in India` : null].filter(Boolean);
  return `${cv.experienceYears} years${parts.length ? ` (${parts.join(", ")})` : ""}`;
}

/**
 * The two CVs side by side: a real table with column and row headers, and a "Same" / "Different" / "Only one has
 * it" verdict per row as text with an icon. Phone, email and passport verdicts come from the stored values (so they
 * are right even when the viewer sees masked values). Contact details are full only with candidates.view_contact.
 */
export function CompareTable({ pair }: { pair: ComparePair }) {
  const { a, b, matched } = pair;
  const passportHidden = <span className="text-muted-foreground">Needs document access</span>;
  const rows: Row[] = [
    { label: "Name", a: a.name, b: b.name, verdict: verdictOf(a.name.trim().toLowerCase(), b.name.trim().toLowerCase()) },
    { label: "Phone", a: a.phone ?? a.phoneMasked, b: b.phone ?? b.phoneMasked, verdict: byPresence(matched.includes("phone"), true, true) },
    { label: "Email", a: text(a.email ?? a.emailMasked), b: text(b.email ?? b.emailMasked), verdict: byPresence(matched.includes("email"), a.emailMasked !== null, b.emailMasked !== null) },
    {
      label: "Passport",
      a: pair.showPassport || !pair.hasPassportNumber.a ? text(a.passportDisplay) : passportHidden,
      b: pair.showPassport || !pair.hasPassportNumber.b ? text(b.passportDisplay) : passportHidden,
      verdict: byPresence(matched.includes("passport"), pair.hasPassportNumber.a, pair.hasPassportNumber.b),
    },
    { label: "Passport expiry", a: a.passportExpiry ? <DateText value={a.passportExpiry} dateOnly /> : text(null), b: b.passportExpiry ? <DateText value={b.passportExpiry} dateOnly /> : text(null), verdict: verdictOf(a.passportExpiry, b.passportExpiry) },
    { label: "Trade", a: a.tradeLabel, b: b.tradeLabel, verdict: verdictOf(a.tradeLabel, b.tradeLabel) },
    { label: "Experience", a: text(experience(a)), b: text(experience(b)), verdict: verdictOf(experience(a), experience(b)) },
    { label: "Preferred country", a: text(a.countryName), b: text(b.countryName), verdict: verdictOf(a.countryCode, b.countryCode) },
    {
      label: "Stage",
      a: <StatusBadge tone={CV_SUBMISSION_STATUS_TONE[a.status]} size="sm">{CV_SUBMISSION_STATUS_LABELS[a.status]}</StatusBadge>,
      b: <StatusBadge tone={CV_SUBMISSION_STATUS_TONE[b.status]} size="sm">{CV_SUBMISSION_STATUS_LABELS[b.status]}</StatusBadge>,
      verdict: verdictOf(a.status, b.status),
    },
    { label: "CV file", a: a.hasCv ? (a.cvName ?? "Attached") : text(null), b: b.hasCv ? (b.cvName ?? "Attached") : text(null), verdict: a.hasCv && b.hasCv ? "skip" : byPresence(false, a.hasCv, b.hasCv) },
    { label: "Applied for", a: text(a.requirementTitle), b: text(b.requirementTitle), verdict: verdictOf(a.requirementEntryId, b.requirementEntryId) },
    { label: "Came from", a: humanize(a.source), b: humanize(b.source), verdict: verdictOf(a.source, b.source) },
    { label: "Received", a: <DateText value={a.createdAt} />, b: <DateText value={b.createdAt} />, verdict: "skip" },
    { label: "Staff remarks", a: a.staffRemarks ? "Yes" : text(null), b: b.staffRemarks ? "Yes" : text(null), verdict: a.staffRemarks && b.staffRemarks ? "skip" : byPresence(false, Boolean(a.staffRemarks), Boolean(b.staffRemarks)) },
    { label: "Linked records", a: linkedList(pair.linked.a), b: linkedList(pair.linked.b), verdict: "skip" },
  ];

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[40rem] text-left text-sm" data-testid="duplicate-compare-table">
        <caption className="sr-only">
          {a.code} and {b.code} side by side
        </caption>
        <thead className="bg-surface-subtle">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium text-muted-foreground">
              Field
            </th>
            {[a, b].map((cv) => (
              <th key={cv.id} scope="col" className="px-4 py-3 font-semibold text-foreground">
                <Link href={`/admin/cv-submissions/${cv.id}`} className="underline-offset-4 hover:underline">
                  {cv.code}
                </Link>
              </th>
            ))}
            <th scope="col" className="px-4 py-3 font-medium text-muted-foreground">
              Compared
            </th>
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
              <td className="px-4 py-3 whitespace-nowrap">
                <VerdictCell verdict={row.verdict} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
