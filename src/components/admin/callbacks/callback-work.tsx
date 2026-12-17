import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { CALLBACK_OUTCOMES, CALLBACK_TIME_WINDOWS } from "@/db/schema/callback-requests";
import { assignCallbackToMeAction, createCallbackTaskAction, logCallbackOutcomeAction, makeCallbackCvAction } from "@/modules/callbacks/actions";
import { CALLBACK_FOLLOW_UP_MAX_DAYS, CALLBACK_MAX_NO_ANSWER, CALLBACK_NOTE_MAX, CALLBACK_OUTCOME_LABELS, CALLBACK_TRADE_MAX, CALLBACK_WINDOW_LABELS } from "@/modules/callbacks/rules";
import type { CallbackDetail } from "@/modules/callbacks/types";
import { staffLeadHref, staffTaskHref } from "@/modules/operations/links";

const OUTCOME_OPTIONS = CALLBACK_OUTCOMES.map((value) => ({ value, label: CALLBACK_OUTCOME_LABELS[value] }));
const WINDOW_OPTIONS = CALLBACK_TIME_WINDOWS.map((value) => ({ value, label: CALLBACK_WINDOW_LABELS[value] }));

const LINK = "font-medium text-teal-strong underline underline-offset-4";

/** Work on one request: log a call, assign it, and make a task, a CV or open the lead it created. */
export function CallbackWork({ detail, canSeeLeads }: { detail: CallbackDetail; canSeeLeads: boolean }) {
  const open = detail.status === "open";
  return (
    <>
      {open ? (
        <SectionCard
          title="Log a call"
          description={`Reached, Wrong number and Not interested close the request. No answer moves it to the next window and closes it after ${CALLBACK_MAX_NO_ANSWER} calls. For a follow-up, choose the day and time of the next call (India time, within ${CALLBACK_FOLLOW_UP_MAX_DAYS} days).`}
        >
          <ActionForm
            action={logCallbackOutcomeAction}
            hidden={{ id: detail.id }}
            fields={[
              { name: "outcome", label: "What happened?", kind: "select", required: true, options: OUTCOME_OPTIONS },
              { name: "followUpDate", label: "Next call on", kind: "date", optional: true, hint: "Only for Follow-up call planned. Monday to Saturday." },
              { name: "followUpWindow", label: "Next call time", kind: "select", optional: true, options: WINDOW_OPTIONS, hint: "Only for Follow-up call planned." },
              { name: "staffNote", label: "Note for the team", kind: "textarea", optional: true, rows: 3, defaultValue: detail.staffNote, hint: `Staff only, never shown to the person. Up to ${CALLBACK_NOTE_MAX} characters. Do not write the phone number.` },
            ]}
            submitLabel="Log the call"
            pendingLabel="Saving…"
            resetOnSuccess
            testId="callback-outcome-form"
          />
        </SectionCard>
      ) : null}

      <SectionCard title="Next steps">
        <ul className="space-y-4 text-sm">
          {open && !detail.assignedToMe ? (
            <li>
              <ActionButton action={assignCallbackToMeAction.bind(null, { id: detail.id })} testId="callback-assign-me">
                Assign to me
              </ActionButton>
            </li>
          ) : null}
          <li className="space-y-1">
            <p className="font-medium text-foreground">Staff task</p>
            {detail.task ? (
              <Link href={staffTaskHref(detail.task.id)} className={LINK}>
                Open the task: {detail.task.title}
              </Link>
            ) : open ? (
              <ActionButton action={createCallbackTaskAction.bind(null, { id: detail.id })} testId="callback-make-task">
                Make a task for me
              </ActionButton>
            ) : (
              <p className="text-muted-foreground">No task was made.</p>
            )}
          </li>
          {detail.topic !== "employer" || detail.cv ? (
            <li className="space-y-1">
              <p className="font-medium text-foreground">CV</p>
              {detail.cv ? (
                <Link href={`/admin/cv-submissions/${detail.cv.id}`} className={LINK}>
                  Open CV {detail.cv.code}
                </Link>
              ) : (
                <ActionDialog
                  title="Make or link a CV"
                  description="If a CV with the same mobile number exists, the request is linked to it. Otherwise a new CV is made with the name and number from this request and the trade you type."
                  trigger={
                    <Button variant="outline" size="sm" data-testid="callback-make-cv">
                      Make or link a CV
                    </Button>
                  }
                >
                  <ActionForm
                    action={makeCallbackCvAction}
                    hidden={{ id: detail.id }}
                    fields={[
                      { name: "tradeLabel", label: "Trade", required: true, placeholder: "For example: TIG welder", hint: `As the person said it on the call. Up to ${CALLBACK_TRADE_MAX} characters.` },
                      {
                        name: "agreed",
                        label: "The person agreed on the call that we keep their name and number with a CV for jobs",
                        kind: "checkbox",
                        required: true,
                        hint: "The request form only agreed to this one call. Without their agreement, do not make a CV.",
                      },
                    ]}
                    submitLabel="Make or link the CV"
                    pendingLabel="Saving…"
                  />
                </ActionDialog>
              )}
            </li>
          ) : null}
          {detail.lead ? (
            <li className="space-y-1">
              <p className="font-medium text-foreground">Lead</p>
              {canSeeLeads ? (
                <Link href={staffLeadHref(detail.lead.id)} className={LINK}>
                  Open lead {detail.lead.code}
                </Link>
              ) : (
                <p className="text-muted-foreground">This employer enquiry is lead {detail.lead.code}. Ask someone who works on leads.</p>
              )}
            </li>
          ) : null}
        </ul>
      </SectionCard>
    </>
  );
}
