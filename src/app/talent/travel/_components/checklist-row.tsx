import { ExternalLink } from "lucide-react";

import { FileLink } from "@/components/files";
import { enumLabel } from "@/components/jobs/labels";
import { StatusBadge } from "@/components/shared/status-badge";
import type { TFunction } from "@/i18n/server";
import type { FileSummary } from "@/modules/files/types";
import type { CandidateMobilisationView } from "@/modules/recruitment/types";
import { partyLabel, travelItemName, travelItemText } from "@/modules/travel-documents/labels";
import { checklistTone, needsWorker } from "@/modules/travel-documents/rules";
import type { TravelSourceLink } from "@/modules/travel-documents/sources";

import { ChecklistSubmit } from "../../applications/application-controls";

type ChecklistItem = CandidateMobilisationView["checklist"][number];

/**
 * One checklist item as the worker sees it: name and short text in their language (staff's words for an item added
 * by hand), who acts, due date, the reason it was returned, the file they may open, official links, the status and,
 * for their own items still to send, the existing upload dialog (submitChecklistAction). Server component.
 */
export function ChecklistRow({
  item,
  file,
  sources,
  t,
  tJobs,
  formatIsoDate,
}: {
  item: ChecklistItem;
  /** Only when the worker may open it. */
  file: FileSummary | null;
  sources: readonly TravelSourceLink[];
  /** worker-travel */
  t: TFunction;
  /** talent-jobs (checklist status words and the dialog). */
  tJobs: TFunction;
  formatIsoDate: (iso: string) => string;
}) {
  const name = travelItemName(t, item);
  const text = travelItemText(t, item);
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 p-4" data-testid={`travel-item-${item.key ?? "custom"}`}>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-medium text-foreground">
          {name}
          {item.isRequired ? null : <span className="ms-2 rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-normal text-muted-foreground">{t("job.optional")}</span>}
        </p>
        {text ? <p className="text-sm whitespace-pre-line text-muted-foreground">{text}</p> : null}
        <p className="text-xs text-muted-foreground">{t("job.whoActs", { party: partyLabel(t, item.responsibleParty) })}</p>
        {item.dueDate ? <p className="text-xs text-muted-foreground">{tJobs("documents.due", { date: formatIsoDate(item.dueDate) })}</p> : null}
        {item.status === "rejected" && item.rejectionReason ? <p className="text-sm whitespace-pre-line text-danger-strong">{tJobs("documents.rejected", { reason: item.rejectionReason })}</p> : null}
        {file ? (
          <div className="pt-1">
            <FileLink file={file} />
          </div>
        ) : null}
        {sources.length ? (
          <ul className="space-y-1 pt-1 text-xs">
            {sources.map(({ kind, source }) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-teal-strong underline underline-offset-2">
                  {t(kind === "renew" ? "source.renewPassport" : "source.official", { name: source.label })}
                  <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                  <span className="sr-only"> {t("link.newTab")}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <span data-testid="travel-item-status" className="inline-flex">
          <StatusBadge tone={checklistTone(item.status)} size="sm">
            {enumLabel(tJobs, "checklistStatus", item.status)}
          </StatusBadge>
        </span>
        {needsWorker(item) ? <ChecklistSubmit itemId={item.id} itemName={name} /> : null}
      </div>
    </li>
  );
}
