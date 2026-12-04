import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { Button } from "@/components/ui/button";
import { clearFlagAction, removeAllowanceAction } from "@/modules/employer-watch/actions";
import { WATCH_REASON_LABELS } from "@/modules/employer-watch/constants";
import type { WatchAllowanceView, WatchFlagRow } from "@/modules/employer-watch/queries";

import { FlagMeta } from "./flag-meta";
import { WatchBadge } from "./watch-badge";

/** One active flag on the employer card: facts, who and when, Clear (orgs.manage) and its live allowances. */
export function FlagItem({ flag, organizationId, canManage, canOpenCv }: { flag: WatchFlagRow & { allowances: WatchAllowanceView[] }; organizationId: string; canManage: boolean; canOpenCv: boolean }) {
  const reason = WATCH_REASON_LABELS[flag.reason];
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0" data-testid="watch-flag">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <WatchBadge level={flag.level} />
            <span className="font-medium text-foreground">{reason}</span>
          </p>
          <FlagMeta flag={flag} canOpenCv={canOpenCv} />
        </div>
        {canManage ? (
          <ActionDialog
            title="Clear this flag"
            description="Clear it when the problem is solved or the flag was a mistake. It stays in the history with your reason."
            trigger={
              <Button size="sm" variant="outline" data-testid="clear-watch-flag">
                Clear<span className="sr-only"> the {reason} flag</span>
              </Button>
            }
          >
            <ActionForm
              action={clearFlagAction}
              hidden={{ flagId: flag.id }}
              fields={[
                { name: "reason", label: "Why it can be cleared", kind: "textarea", required: true, rows: 3 },
                ...(flag.level === "do_not_send" ? [{ name: "keepOnWatch", label: "Keep the employer on Watch", kind: "checkbox" as const, hint: "Adds a Watch flag with the same facts, so staff still see a warning." }] : []),
              ]}
              submitLabel="Clear flag"
            />
          </ActionDialog>
        ) : null}
      </div>
      <p className="text-sm whitespace-pre-line text-foreground">{flag.details}</p>
      {flag.allowances.length ? (
        <div className="rounded-lg bg-surface-subtle p-3">
          <p className="text-xs font-medium text-foreground">Allowed anyway</p>
          <ul className="mt-1 space-y-2">
            {flag.allowances.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="watch-allowance">
                <span className="min-w-0">
                  {a.href ? (
                    <Link href={a.href} className="font-medium underline underline-offset-4">
                      {a.label}
                    </Link>
                  ) : (
                    <span className="font-medium">{a.label}</span>
                  )}
                  <span className="text-muted-foreground">
                    {" "}
                    by {a.allowedByName ?? "a former team member"} on <DateText value={a.createdAt} />: {a.reason}
                  </span>
                </span>
                {canManage ? (
                  <ActionButton
                    action={removeAllowanceAction.bind(null, { organizationId, subject: a.subject, subjectId: a.subjectId })}
                    confirm={{ title: "Remove this allowance?", description: "While the flag is active, the steps for it are blocked again.", confirmLabel: "Remove", destructive: true }}
                  >
                    Remove<span className="sr-only"> the allowance for {a.label}</span>
                  </ActionButton>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}
