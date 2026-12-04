import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type FamilyContactListItem = {
  id: string;
  name: string;
  /** Translated relation, e.g. "Mother". */
  relation: string;
  /** Full or masked number, as the viewer may see it. */
  phone: string;
  /** Short facts shown on one line ("Messages by WhatsApp", "in Telugu", "Added on 3 Dec 2026"). */
  meta: ReactNode[];
  /** A highlighted note, e.g. "They stopped the messages on 5 Dec 2026." */
  note?: ReactNode;
  /** Buttons (remove, send). */
  actions?: ReactNode;
};

/**
 * Family contacts of one worker (presentational; server-component friendly). Used on the People Portal page, the
 * check-in page and the staff CV card, each passing its own wording, number masking and buttons.
 */
export function FamilyContactList({ items, emptyText, className, testId }: { items: FamilyContactListItem[]; emptyText?: string; className?: string; testId?: string }) {
  if (!items.length) return emptyText ? <p className={cn("text-sm text-muted-foreground", className)}>{emptyText}</p> : null;
  return (
    <ul className={cn("divide-y divide-border rounded-xl border border-border bg-white", className)} data-testid={testId}>
      {items.map((c) => (
        <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 p-4" data-testid="family-contact">
          <div className="min-w-0 space-y-1">
            <p className="font-medium text-foreground">
              {c.name} <span className="font-normal text-muted-foreground">({c.relation})</span>
            </p>
            <p className="text-sm text-foreground" dir="ltr">
              {c.phone}
            </p>
            {c.meta.length ? (
              <p className="text-sm text-muted-foreground">
                {c.meta.map((m, i) => (
                  <Fragment key={i}>
                    {i ? " · " : null}
                    {m}
                  </Fragment>
                ))}
              </p>
            ) : null}
            {c.note ? <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-strong">{c.note}</p> : null}
          </div>
          {c.actions ? <div className="flex flex-wrap items-center gap-2">{c.actions}</div> : null}
        </li>
      ))}
    </ul>
  );
}
