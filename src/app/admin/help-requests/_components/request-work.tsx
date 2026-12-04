import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { AssignSelect } from "@/components/admin/assign-select";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import type { SelectOption } from "@/components/shared/types";
import { HELP_REQUEST_OUTCOMES } from "@/db/schema/help-requests";
import { HELP_OUTCOME_LABELS } from "@/modules/help-requests/labels";
import type { HelpRequestDetail } from "@/modules/help-requests/queries";

import { addHelpRequestNoteAction, assignHelpRequestAction, resolveHelpRequestAction, takeHelpRequestAction } from "../actions";

const OUTCOME_OPTIONS = HELP_REQUEST_OUTCOMES.map((o) => ({ value: o, label: HELP_OUTCOME_LABELS[o] }));

/** Take it, assign, resolve with what happened (hidden once resolved) and notes (always). */
export function RequestWork({ detail, staff, viewerId }: { detail: HelpRequestDetail; staff: SelectOption[]; viewerId: string }) {
  const r = detail.request;
  const resolved = r.status === "resolved";
  const mine = r.status === "in_progress" && r.assignedToUserId === viewerId;
  return (
    <>
      {resolved ? (
        <SectionCard title="Resolved">
          <KeyValueList
            dense
            items={[
              { label: "What happened", value: r.outcome ? HELP_OUTCOME_LABELS[r.outcome] : null },
              { label: "What was done", value: r.resolutionNote ? <span className="whitespace-pre-line">{r.resolutionNote}</span> : null },
              { label: "By", value: detail.resolverName },
              { label: "On", value: <DateText value={r.resolvedAt} mode="datetime" /> },
            ]}
          />
        </SectionCard>
      ) : (
        <SectionCard title="Work on it">
          <div className="space-y-5">
            {mine ? (
              <p className="text-sm text-muted-foreground">You are working on this request.</p>
            ) : (
              <ActionButton action={takeHelpRequestAction.bind(null, { id: r.id })} variant="default" size="default" testId="take-help-request">
                {r.assignedToUserId ? "Take over" : "Take it"}
              </ActionButton>
            )}
            <AssignSelect action={assignHelpRequestAction} recordId={r.id} options={staff} current={r.assignedToUserId} />
            <ActionForm
              action={resolveHelpRequestAction}
              hidden={{ id: r.id }}
              submitLabel="Resolve"
              pendingLabel="Resolving…"
              submitVariant="outline"
              testId="resolve-help-request"
              intro={<p className="text-sm text-muted-foreground">Resolve only when the worker is safe or helped, or you could not reach them after trying. A new press opens a new request.</p>}
              fields={[
                { name: "outcome", label: "What happened", kind: "select", required: true, options: OUTCOME_OPTIONS },
                { name: "note", label: "What you did", kind: "textarea", required: true, rows: 3, placeholder: "e.g. Spoke to the worker and the employer, salary paid on 12th" },
              ]}
            />
          </div>
        </SectionCard>
      )}
      <SectionCard title="Add a note" description="Staff only. The worker never sees notes.">
        <ActionForm
          action={addHelpRequestNoteAction}
          hidden={{ id: r.id }}
          submitLabel="Add note"
          submitVariant="outline"
          resetOnSuccess
          testId="help-note-form"
          fields={[{ name: "note", label: "Note", kind: "textarea", required: true, rows: 3 }]}
        />
      </SectionCard>
    </>
  );
}
