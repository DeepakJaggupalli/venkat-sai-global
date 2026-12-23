import { ExternalLink } from "lucide-react";

import type { AdminFieldSpec } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import type { KeyValueItem } from "@/components/shared/key-value-list";
import { StatusBadge } from "@/components/shared/status-badge";
import { WORKER_INSURANCE_SCHEMES, type workerWelfare } from "@/db/schema/worker-welfare";
import { BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";
import { INSURANCE_SCHEME_LABELS, POLICY_STATE_LABELS, POLICY_STATE_TONE, type PolicyState } from "@/modules/worker-welfare/labels";
import { daysBetween, helplineHref } from "@/modules/worker-welfare/rules";

type WelfareRow = typeof workerWelfare.$inferSelect;

export const WELFARE_LINK = "font-medium text-teal-strong underline underline-offset-4";

/** "Policy ends soon" etc. as a badge (text, not colour only). */
export function PolicyStateBadge({ state }: { state: PolicyState }) {
  return (
    <StatusBadge tone={POLICY_STATE_TONE[state]} size="sm">
      {POLICY_STATE_LABELS[state]}
    </StatusBadge>
  );
}

/** The policy as typed by staff (the full number: staff only). */
export function policyItems(row: WelfareRow | null, today: string): KeyValueItem[] {
  if (!row) return [];
  const href = helplineHref(row.insurerHelpline);
  const left = row.policyEndsOn ? daysBetween(today, row.policyEndsOn) : null;
  return [
    { label: "Policy", value: row.insuranceScheme ? INSURANCE_SCHEME_LABELS[row.insuranceScheme] : null },
    { label: "Policy number", value: row.policyNumber ? <span className="font-mono">{row.policyNumber}</span> : null },
    { label: "Insurer", value: row.insurerName },
    {
      label: "Insurer's helpline",
      value: row.insurerHelpline ? (
        href ? (
          <a href={href} className={WELFARE_LINK} {...(href.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {row.insurerHelpline}
          </a>
        ) : (
          row.insurerHelpline
        )
      ) : null,
    },
    {
      label: "Cover",
      value:
        row.policyStartsOn || row.policyEndsOn ? (
          <span>
            {row.policyStartsOn ? <DateText value={row.policyStartsOn} dateOnly /> : "Start not recorded"} to {row.policyEndsOn ? <DateText value={row.policyEndsOn} dateOnly /> : "end not recorded"}
            {left !== null ? <span className="text-muted-foreground">{left < 0 ? ` (ended ${-left} days ago)` : ` (${left} days left)`}</span> : null}
          </span>
        ) : null,
    },
    ...(row.notes ? [{ label: "Notes (staff only)", value: <span className="whitespace-pre-line">{row.notes}</span>, fullWidth: true }] : []),
  ];
}

/** The policy fields of both cards' edit forms. */
export function policyFields(row: WelfareRow | null): AdminFieldSpec[] {
  return [
    {
      name: "insuranceScheme",
      label: "Policy",
      kind: "select",
      optional: true,
      allowClear: true,
      options: WORKER_INSURANCE_SCHEMES.map((value) => ({ value, label: INSURANCE_SCHEME_LABELS[value] })),
      defaultValue: row?.insuranceScheme ?? null,
      hint: "Record what is on the policy. Whether PBBY is needed is shown on eMigrate.",
    },
    { name: "policyNumber", label: "Policy number", optional: true, defaultValue: row?.policyNumber ?? "", hint: "As printed. The worker sees only the last 4 characters." },
    { name: "insurerName", label: "Insurer", optional: true, defaultValue: row?.insurerName ?? "" },
    { name: "insurerHelpline", label: "Insurer's helpline or claims contact", optional: true, defaultValue: row?.insurerHelpline ?? "", hint: "Exactly as printed on the policy: a phone number, email or https link." },
    { name: "policyStartsOn", label: "Cover starts", kind: "date", optional: true, defaultValue: row?.policyStartsOn ?? "" },
    { name: "policyEndsOn", label: "Cover ends", kind: "date", optional: true, defaultValue: row?.policyEndsOn ?? "" },
    { name: "notes", label: "Notes (staff only)", kind: "textarea", optional: true, rows: 2, defaultValue: row?.notes ?? "", wide: true, hint: "Never shown to the worker." },
  ];
}

/** The official PBBY and eMigrate pages (who needs PBBY is decided there, never by this system). */
export function OfficialPolicyLinks() {
  const links = [BEFORE_YOU_FLY_SOURCES.pbby, BEFORE_YOU_FLY_SOURCES.emigrate];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {links.map((s) => (
        <li key={s.url}>
          <a href={s.url} target="_blank" rel="noopener noreferrer" className={`${WELFARE_LINK} inline-flex items-center gap-1`}>
            {s.label}
            <ExternalLink aria-hidden="true" className="size-3" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
