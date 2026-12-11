import { ActionButton } from "@/components/admin/action-button";
import type { SelectOption } from "@/components/shared/types";
import { actionsFor } from "@/modules/walkin-queue/rules";
import { tokenAction } from "@/modules/walkin-queue/actions";
import { TOKEN_ACTION_LABELS } from "@/modules/walkin-queue/schemas";

import { CallNextControl } from "./call-next-control";

export type CounterState = {
  name: string;
  /** The token called to this counter now. */
  current: { tokenId: string; number: number; firstName: string | null; slotTitle: string | null; callCount: number } | null;
};

/**
 * One card per counter or room: the person called there now with Served / Did not come / Skip / Call again / Back to
 * waiting / Cancel, or Call next when the counter is free.
 */
export function CounterPanel({ dayId, counters, slotOptions, waiting }: { dayId: string; counters: CounterState[]; slotOptions: SelectOption[]; waiting: number }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2" data-testid="counter-panel">
      {counters.map((c) => (
        <li key={c.name} className="space-y-3 rounded-xl border border-border bg-white p-4" data-testid="counter-card" data-counter={c.name}>
          <h3 className="font-heading text-base font-semibold text-foreground">{c.name}</h3>
          {c.current ? (
            <div className="space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Called now</p>
                <p className="font-heading text-4xl font-bold text-foreground tabular-nums" data-testid="counter-current">
                  {c.current.number}
                </p>
                <p className="text-sm text-foreground">
                  {c.current.firstName ?? "Name cleared"}
                  {c.current.slotTitle ? <span className="text-muted-foreground"> · {c.current.slotTitle}</span> : null}
                </p>
                {c.current.callCount > 1 ? <p className="text-xs text-muted-foreground">Called {c.current.callCount} times</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {actionsFor("called").map((action) =>
                  action === "cancel" ? (
                    <ActionButton
                      key={action}
                      action={tokenAction.bind(null, { dayId, tokenId: c.current!.tokenId, action })}
                      variant="ghost"
                      testId={`token-${action}`}
                      confirm={{ title: `Cancel token ${c.current!.number}?`, description: "Use this for a token given by mistake or twice. It cannot be undone.", confirmLabel: "Cancel token", destructive: true }}
                    >
                      {TOKEN_ACTION_LABELS[action]}
                    </ActionButton>
                  ) : (
                    <ActionButton key={action} action={tokenAction.bind(null, { dayId, tokenId: c.current!.tokenId, action })} variant={action === "served" ? "default" : "outline"} testId={`token-${action}`}>
                      {TOKEN_ACTION_LABELS[action]}
                    </ActionButton>
                  ),
                )}
              </div>
            </div>
          ) : (
            <CallNextControl dayId={dayId} counter={c.name} slotOptions={slotOptions} waiting={waiting} />
          )}
        </li>
      ))}
    </ul>
  );
}
