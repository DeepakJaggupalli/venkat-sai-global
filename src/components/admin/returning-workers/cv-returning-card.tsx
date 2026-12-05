import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { logger } from "@/lib/logger";
import { orderCountryOptions } from "@/modules/help-requests/rules";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { saveReturnAction } from "@/modules/returning-workers/actions";
import { getCvReturnCard, officeToday, type CvReturnCard } from "@/modules/returning-workers/queries";
import { contractEndText, OUTCOME_LABELS, RETURNING_PATH, shortDate, SOURCE_LABELS, STATUS_LABELS, STATUS_TONE } from "@/modules/returning-workers/rules";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { CloseReturnDialog, EditReturnDialog, ReopenReturnDialog } from "./return-dialogs";
import { returnFields } from "./return-fields";
import { WorkHistory } from "./work-history";

const LIST_LINK = "font-medium text-teal-strong underline underline-offset-4";

/**
 * "Returning worker" on the CV page (candidates.manage). A Departed CV: what the worker told us (or staff recorded)
 * about coming back, with edit, close and reopen, or a form to record it after a call. Any other CV whose number we
 * placed before: "Worked with us before" with that history. Nothing while switched off or if loading fails.
 */
export async function ReturningWorkerCvCard({ cvSubmissionId }: { cvSubmissionId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.manage")) return null;
  let data: CvReturnCard | null;
  try {
    if (!(await featureOn("ops.returning_workers"))) return null;
    data = await getCvReturnCard(ctx, cvSubmissionId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV returning worker card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data) return null;

  if (data.kind === "earlier") {
    return (
      <SectionCard title="Worked with us before" description="We placed this mobile number abroad before. History from our own records; only staff see it.">
        <div className="space-y-3 text-sm" data-testid="cv-worked-before">
          <ul className="space-y-1">
            {data.placements.map((p) => (
              <li key={p.id}>
                <Link href={`/admin/cv-submissions/${p.id}`} className={LIST_LINK}>
                  {p.code}
                </Link>{" "}
                · {p.trade} · {[p.employer, p.countryName].filter(Boolean).join(", ") || "employer and country not recorded"} · travelled <DateText value={p.departedAt} />
              </li>
            ))}
          </ul>
          <WorkHistory history={data.history} />
          {data.open ? (
            <p>
              <StatusBadge size="sm" tone={STATUS_TONE[data.open.status]}>
                {STATUS_LABELS[data.open.status]}
              </StatusBadge>{" "}
              on {data.open.cvCode} ·{" "}
              <Link href={RETURNING_PATH} className={LIST_LINK}>
                Returning workers
              </Link>
            </p>
          ) : null}
        </div>
      </SectionCard>
    );
  }

  const { row, cv } = data;
  const today = officeToday();
  const countries = orderCountryOptions(await countryOptions());
  const who = `CV ${cv.code}`;

  return (
    <SectionCard title="Returning worker" description="Is the worker back and looking for work, or still abroad until a known contract end? Only staff see these details.">
      <div className="space-y-3 text-sm" data-testid="cv-returning-card">
        {row ? (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <StatusBadge size="sm" tone={STATUS_TONE[row.status]}>
                {STATUS_LABELS[row.status]}
              </StatusBadge>
              <span className="text-muted-foreground">
                {SOURCE_LABELS[row.source]} · <DateText value={row.updatedAt} mode="datetime" />
              </span>
            </p>
            <p className="text-foreground" data-testid="cv-returning-state">
              {row.status === "available"
                ? row.availableFrom && row.availableFrom > today
                  ? `Can start from ${shortDate(row.availableFrom)}`
                  : "Can start now"
                : row.status === "abroad" && row.contractEndsOn
                  ? `Contract ends ${shortDate(row.contractEndsOn)} · ${contractEndText(row.contractEndsOn, today)}`
                  : row.outcome
                    ? OUTCOME_LABELS[row.outcome]
                    : "Closed"}
            </p>
            {row.workerNote ? <p className="rounded-lg bg-surface-subtle p-3 whitespace-pre-line">Worker: “{row.workerNote}”</p> : null}
            {row.staffNote ? <p className="rounded-lg bg-surface-subtle p-3 whitespace-pre-line">Staff note: {row.staffNote}</p> : null}
            <div className="flex flex-wrap gap-2">
              {row.status === "closed" ? (
                data.isLatest ? (
                  <ReopenReturnDialog id={row.id} today={today} who={who} />
                ) : null
              ) : (
                <>
                  {/* Only the latest placement of the number can be changed (the service refuses the others); an older open record can still be closed. */}
                  {data.isLatest ? (
                    <EditReturnDialog
                      cvSubmissionId={cv.id}
                      who={who}
                      countries={countries}
                      values={{ status: row.status, availableFrom: row.availableFrom, returnedOn: row.returnedOn, contractEndsOn: row.contractEndsOn, countryCodes: row.countryCodes, trades: row.trades, staffNote: row.staffNote }}
                    />
                  ) : null}
                  <CloseReturnDialog id={row.id} newer={data.newerApplications} who={who} />
                </>
              )}
            </div>
            <p>
              <Link href={`${RETURNING_PATH}?tab=${row.status === "available" ? "available" : row.status === "abroad" ? "coming" : "closed"}`} className={LIST_LINK}>
                Open Returning workers
              </Link>
            </p>
          </>
        ) : data.isLatest ? (
          <>
            <p className="text-muted-foreground">Nothing recorded yet. After a call, record whether the worker is back or when the contract ends.</p>
            <ActionForm
              action={saveReturnAction}
              hidden={{ cvSubmissionId: cv.id }}
              submitLabel="Save"
              submitVariant="outline"
              columns={2}
              testId="cv-returning-form"
              fields={returnFields({ status: null, availableFrom: null, returnedOn: null, contractEndsOn: null, countryCodes: [], trades: [cv.trade], staffNote: null }, countries)}
            />
          </>
        ) : (
          <p className="text-muted-foreground">
            A later placement exists
            {data.latest ? (
              <>
                {": record the return on "}
                <Link href={`/admin/cv-submissions/${data.latest.id}`} className={LIST_LINK}>
                  {data.latest.code}
                </Link>
              </>
            ) : null}
            .
          </p>
        )}
      </div>
    </SectionCard>
  );
}
