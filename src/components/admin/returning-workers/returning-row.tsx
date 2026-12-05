import { CircleCheck, MessageCircle } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { CV_SUBMISSION_STATUS_LABELS, CV_SUBMISSION_STATUS_TONE } from "@/modules/operations/cv-submission-schemas";
import { markRedeployedAction } from "@/modules/returning-workers/actions";
import type { ReturningListItem } from "@/modules/returning-workers/queries";
import { contractEndText, OUTCOME_LABELS, RETURNING_PATH, shortDate, SOURCE_LABELS, STATUS_LABELS, STATUS_TONE } from "@/modules/returning-workers/rules";

import { CloseReturnDialog, EditReturnDialog, ReopenReturnDialog } from "./return-dialogs";
import { WorkHistory } from "./work-history";

/**
 * One returning worker on the staff list: who they are (masked number), the placement they came back from, what they
 * told us, the history from our own records and the next steps (WhatsApp through the logged route, edit, close or
 * reopen). A later application with the same number shows as a hint with "Mark redeployed".
 */
export function ReturningRow({ item, canContact, countries, today }: { item: ReturningListItem; canContact: boolean; countries: SelectOption[]; today: string }) {
  const who = `${item.cv.name} (${item.cv.code})`;
  const open = item.status !== "closed";
  return (
    <li className="flex flex-col gap-4 p-4 lg:flex-row lg:items-start lg:justify-between" data-testid="returning-row">
      <div className="min-w-0 flex-1 space-y-2">
        <p className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/cv-submissions/${item.cv.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
            {item.cv.name}
          </Link>
          <span className="text-sm text-muted-foreground">
            {item.cv.code} · {item.cv.trade}
          </span>
          <StatusBadge size="sm" tone={STATUS_TONE[item.status]}>
            {STATUS_LABELS[item.status]}
          </StatusBadge>
          <StatusBadge size="sm" tone={CV_SUBMISSION_STATUS_TONE[item.cv.status] ?? "neutral"} srPrefix="CV stage:">
            {CV_SUBMISSION_STATUS_LABELS[item.cv.status]}
          </StatusBadge>
          <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{item.cv.phoneMasked}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          Last placement: {[item.placement.employer ?? "employer not recorded", item.placement.countryName ?? "country not recorded"].join(", ")} · travelled <DateText value={item.placement.departedAt} />
        </p>
        <p className="text-sm text-foreground" data-testid="returning-dates">
          {item.status === "available" ? (
            <>
              {item.availableFrom && item.availableFrom > today ? `Can start from ${shortDate(item.availableFrom)}` : "Can start now"}
              {item.returnedOn ? ` · came back ${shortDate(item.returnedOn)}` : ""}
              {item.availableSince ? (
                <>
                  {" "}
                  · told us <RelativeTime value={item.availableSince} />
                </>
              ) : null}
            </>
          ) : item.status === "abroad" && item.contractEndsOn ? (
            <>
              Contract ends {shortDate(item.contractEndsOn)} · <span className="font-medium">{contractEndText(item.contractEndsOn, today)}</span>
              {item.remindedAt ? " · reminder sent" : ""}
            </>
          ) : (
            <>
              {item.outcome ? OUTCOME_LABELS[item.outcome] : "Closed"}
              {item.closedAt ? (
                <>
                  {" "}
                  · <DateText value={item.closedAt} />
                </>
              ) : null}
              {item.closedByName ? ` · ${item.closedByName}` : item.outcome === "expired" ? " · automatically" : ""}
              {item.newCv ? (
                <>
                  {" · new application "}
                  <Link href={`/admin/cv-submissions/${item.newCv.id}`} className="underline underline-offset-4">
                    {item.newCv.code}
                  </Link>
                </>
              ) : null}
            </>
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          Wants: {item.wantedCountries.length ? item.wantedCountries.join(", ") : "any country"} · {item.trades.join(", ") || item.cv.trade}
        </p>
        {item.workerNote ? <p className="rounded-lg bg-surface-subtle p-3 text-sm whitespace-pre-line">Worker: “{item.workerNote}”</p> : null}
        {item.staffNote ? <p className="rounded-lg bg-surface-subtle p-3 text-sm whitespace-pre-line">Staff note: {item.staffNote}</p> : null}
        <p className="text-xs text-muted-foreground">
          {SOURCE_LABELS[item.source]}
          {item.updatedByName ? ` · ${item.updatedByName}` : ""} · updated <RelativeTime value={item.updatedAt} />
        </p>
        <WorkHistory history={item.history} />
        {item.newerApplication ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-info/30 bg-info-soft p-3 text-sm" data-testid="returning-new-application">
            <span>
              New application found:{" "}
              <Link href={`/admin/cv-submissions/${item.newerApplication.id}`} className="font-medium underline underline-offset-4">
                {item.newerApplication.code}
              </Link>{" "}
              ({CV_SUBMISSION_STATUS_LABELS[item.newerApplication.status]})
            </span>
            <ActionButton
              action={markRedeployedAction.bind(null, { id: item.id, newCvSubmissionId: item.newerApplication.id })}
              icon={<CircleCheck aria-hidden="true" />}
              confirm={{ title: "Close as redeployed?", description: `The record closes and links ${item.newerApplication.code}. Do this once the worker has a new job through us.`, confirmLabel: "Mark redeployed" }}
              testId="returning-mark-redeployed"
            >
              Mark redeployed<span className="sr-only"> {who}</span>
            </ActionButton>
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2 lg:max-w-56 lg:justify-end">
        {canContact && item.cv.hasPhone ? (
          <Button asChild size="sm" variant="outline">
            <a href={`${RETURNING_PATH}/${item.id}/whatsapp`} target="_blank" rel="noopener noreferrer" data-testid="returning-whatsapp">
              <MessageCircle aria-hidden="true" />
              WhatsApp<span className="sr-only"> {who} (opens WhatsApp)</span>
            </a>
          </Button>
        ) : null}
        {/* Only the latest placement of the number can be changed or reopened (the service refuses the others). */}
        {open ? (
          <>
            {item.isLatest ? (
              <EditReturnDialog
                cvSubmissionId={item.cv.id}
                who={who}
                countries={countries}
                values={{ status: item.status, availableFrom: item.availableFrom, returnedOn: item.returnedOn, contractEndsOn: item.contractEndsOn, countryCodes: item.countryCodes, trades: item.trades, staffNote: item.staffNote }}
              />
            ) : null}
            <CloseReturnDialog id={item.id} newer={item.newerApplications} who={who} />
          </>
        ) : item.isLatest ? (
          <ReopenReturnDialog id={item.id} today={today} who={who} />
        ) : null}
      </div>
    </li>
  );
}
