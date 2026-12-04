import { MessageCircle, Phone } from "lucide-react";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { resolveContractCheckAction } from "@/app/admin/checkins/contracts/actions";
import { CONTRACT_ANSWER_LABELS, CONTRACT_OUTCOME_LABELS, CONTRACT_OUTCOME_VALUES, CONTRACT_STATUS_LABELS, sourceText } from "@/modules/contract-checks/rules";
import type { ContractProblemItem } from "@/modules/contract-checks/service";
import type { StaffContext } from "@/modules/identity/authz";

import { WatchListLink } from "./watch-list-link";

const OUTCOME_OPTIONS = CONTRACT_OUTCOME_VALUES.map((value) => ({ value, label: CONTRACT_OUTCOME_LABELS[value] }));

/** Close an open contract problem with what staff found (queue rows and the CV page card). */
export function ResolveContractCheckForm({ id }: { id: string }) {
  return (
    <ActionForm
      action={resolveContractCheckAction}
      hidden={{ id }}
      submitLabel="Mark resolved"
      submitVariant="outline"
      testId="contract-resolve-form"
      fields={[
        { name: "outcome", label: "What you found", kind: "select", required: true, options: OUTCOME_OPTIONS },
        {
          name: "note",
          label: "What you did",
          kind: "textarea",
          rows: 2,
          hint: "Talk to the worker before you contact the employer.",
          placeholder: "e.g. Spoke to the worker and the employer; salary corrected from next month",
        },
      ]}
    />
  );
}

/** Answer and status of a contract check. */
export function ContractAnswerBadges({ item }: { item: Pick<ContractProblemItem, "answer" | "status"> }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <StatusBadge size="sm" tone={item.answer === "yes" ? "success" : item.answer === "no" ? "danger" : "warning"}>
        {CONTRACT_ANSWER_LABELS[item.answer]}
      </StatusBadge>
      {item.status === "ok" ? null : (
        <StatusBadge size="sm" tone={item.status === "open" ? "warning" : "neutral"}>
          {CONTRACT_STATUS_LABELS[item.status]}
        </StatusBadge>
      )}
    </span>
  );
}

/** What staff recorded when they closed the item. */
export function ContractResolution({ item }: { item: Pick<ContractProblemItem, "outcome" | "staffNote" | "resolvedAt" | "resolvedByName"> }) {
  if (!item.outcome) return null;
  return (
    <div className="space-y-1 rounded-lg bg-surface-subtle p-3 text-sm" data-testid="contract-resolution">
      <p className="font-medium text-foreground">{CONTRACT_OUTCOME_LABELS[item.outcome]}</p>
      {item.staffNote ? <p className="whitespace-pre-line text-foreground">{item.staffNote}</p> : null}
      <p className="text-xs text-muted-foreground">
        {item.resolvedByName ?? "Staff"}
        {item.resolvedAt ? (
          <>
            , <DateText value={item.resolvedAt} mode="datetime" />
          </>
        ) : null}
      </p>
    </div>
  );
}

/** One item in the Contract problems queue. WhatsApp and Call need the full number (candidates.view_contact). */
export function ContractProblemRow({ item, ctx }: { item: ContractProblemItem; ctx: StaffContext }) {
  const firstName = item.name.trim().split(/\s+/)[0] ?? item.name;
  const { phone } = item;
  return (
    <li className="space-y-3 p-4" data-testid="contract-problem-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-navy">
            {item.name} · {item.trade}
          </p>
          <p className="text-sm text-muted-foreground">
            {[item.employer ?? "Employer not recorded", item.country, phone ?? `${item.phoneMasked} (needs the contact details permission)`].filter(Boolean).join(" · ")} ·{" "}
            <Link href={`/admin/cv-submissions/${item.cvSubmissionId}`} className="underline underline-offset-4">
              {item.cvCode}
            </Link>
          </p>
        </div>
        <ContractAnswerBadges item={item} />
      </div>
      {item.comment ? <p className="rounded-lg bg-danger-soft p-3 text-sm whitespace-pre-line">“{item.comment}”</p> : null}
      <p className="text-sm text-muted-foreground">
        {sourceText(item.source, item.dayMark)} · <DateText value={item.answeredAt} mode="datetime" />
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {phone ? (
          <>
            <Button asChild size="sm">
              <a href={`https://wa.me/${phone.replace(/[^\d]/g, "")}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" />
                WhatsApp {firstName}
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={`tel:${phone}`}>
                <Phone aria-hidden="true" />
                Call
              </a>
            </Button>
          </>
        ) : null}
        <WatchListLink ctx={ctx} cvSubmissionId={item.cvSubmissionId} organizationId={item.organizationId} employer={item.employer} />
      </div>
      {item.status === "open" ? (
        <div className="max-w-md">
          <ResolveContractCheckForm id={item.id} />
        </div>
      ) : (
        <ContractResolution item={item} />
      )}
    </li>
  );
}
