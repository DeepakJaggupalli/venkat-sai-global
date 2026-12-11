"use client";

import { BadgeCheck, Building2, Flag, Handshake, TriangleAlert } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { formatLabel } from "@/components/messages/labels";
import { Button } from "@/components/ui/button";
import type { StaffIdentifierKind } from "@/db/schema/staff-verifications";
import { cn } from "@/lib/utils";
import { MONEY_REPORT_KIND } from "@/modules/partner-trust/rules";
import { parseStaffCheckQuery, primaryKind } from "@/modules/staff-check/rules";
import type { StaffCheckResult } from "@/modules/staff-check/types";

import { useReportPrefill } from "./prefill-context";

export type CheckResultLabels = {
  /** "{name} works for Venkat Sai Global" */
  staffTitle: string;
  /** "Role: {role}" */
  staffRole: string;
  staffBody: string;
  staffCaution: string;
  /** "{name} is a sourcing partner of Venkat Sai Global" */
  partnerTitle: string;
  /** "Works in: {area}" */
  partnerArea: string;
  partnerBody: string;
  partnerCaution: string;
  partnerReport: string;
  officePhone: string;
  officeEmail: string;
  officeBody: string;
  notFoundTitle: string;
  notFoundBody: string;
  report: Record<StaffIdentifierKind, string>;
};

const TONES = {
  staff: { box: "border-success/40 bg-success-soft", icon: "text-success-strong" },
  partner: { box: "border-success/40 bg-success-soft", icon: "text-success-strong" },
  office: { box: "border-info/30 bg-info-soft", icon: "text-info" },
  not_found: { box: "border-warning/50 bg-warning-soft", icon: "text-warning-strong" },
} as const;

/**
 * The answer of a check. The heading carries the meaning (the colour and icon only repeat it). A confirmed person
 * shows only the public name and role an admin entered, a confirmed sourcing partner only its public name and area
 * (with a button to report a money demand by that partner); "not found" says nothing else about the person and offers
 * to report the value that was checked.
 */
export function CheckResult({ result, query, labels }: { result: StaffCheckResult; query: string; labels: CheckResultLabels }) {
  const { requestReport } = useReportPrefill();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tone = TONES[result.status];
  const icon = result.status === "staff" ? <BadgeCheck /> : result.status === "partner" ? <Handshake /> : result.status === "office" ? <Building2 /> : <TriangleAlert />;

  // A new answer takes focus, so keyboard and screen reader users land on it.
  useEffect(() => {
    headingRef.current?.focus();
  }, [result]);

  let title: string;
  let body: ReactNode;
  if (result.status === "staff") {
    title = formatLabel(labels.staffTitle, { name: result.name });
    body = (
      <>
        <p className="font-semibold text-foreground">{formatLabel(labels.staffRole, { role: result.role })}</p>
        <p>{labels.staffBody}</p>
        <p className="rounded-lg bg-white/70 p-3 text-sm leading-6">{labels.staffCaution}</p>
      </>
    );
  } else if (result.status === "partner") {
    title = formatLabel(labels.partnerTitle, { name: result.name });
    body = (
      <>
        {result.area ? <p className="font-semibold text-foreground">{formatLabel(labels.partnerArea, { area: result.area })}</p> : null}
        <p>{labels.partnerBody}</p>
        <p className="rounded-lg bg-white/70 p-3 text-sm leading-6">{labels.partnerCaution}</p>
        <Button type="button" variant="outline" className="min-h-11 bg-white" onClick={() => requestReport(query.trim(), MONEY_REPORT_KIND)} data-testid="report-partner">
          <Flag aria-hidden="true" />
          {labels.partnerReport}
        </Button>
      </>
    );
  } else if (result.status === "office") {
    title = result.kind === "phone" ? labels.officePhone : labels.officeEmail;
    body = <p>{labels.officeBody}</p>;
  } else {
    const kind = primaryKind(parseStaffCheckQuery(query)) ?? "phone";
    title = labels.notFoundTitle;
    body = (
      <>
        <p>{labels.notFoundBody}</p>
        <Button type="button" variant="outline" className="min-h-11 bg-white" onClick={() => requestReport(query.trim())} data-testid="report-checked">
          <Flag aria-hidden="true" />
          {labels.report[kind]}
        </Button>
      </>
    );
  }

  return (
    <section aria-labelledby="staff-check-result-title" className={cn("space-y-3 rounded-2xl border p-5 sm:p-6", tone.box)} data-testid="staff-check-result" data-status={result.status}>
      <h3 id="staff-check-result-title" ref={headingRef} tabIndex={-1} className="flex items-start gap-3 font-heading text-xl font-semibold text-foreground outline-none">
        <span aria-hidden="true" className={cn("mt-0.5 shrink-0 [&_svg]:size-6", tone.icon)}>
          {icon}
        </span>
        {title}
      </h3>
      <div className="space-y-3 text-base leading-7 text-foreground">{body}</div>
    </section>
  );
}
