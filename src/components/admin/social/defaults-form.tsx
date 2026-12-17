"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SocialTickChannel } from "@/db/schema/social-posts";
import { saveSocialDefaultsAction } from "@/modules/social/choices-actions";
import type { SocialContentType } from "@/modules/social/types";

export type SocialDefaultsRow = {
  type: SocialContentType;
  label: string;
  /** The type's own switch (with its parents) is on. */
  switchOn: boolean;
  switchKey: string;
  /** Channels this type can use (Google for requirement posters only). */
  channels: SocialTickChannel[];
  checked: SocialTickChannel[];
};

/** /admin/social/defaults: content type × channel ticks (checkbox names "<type>[]"). */
export function SocialDefaultsForm({ rows, columns, canEdit }: { rows: SocialDefaultsRow[]; columns: { channel: SocialTickChannel; label: string }[]; canEdit: boolean }) {
  const [state, formAction] = useActionState(saveSocialDefaultsAction, null);
  useActionToast(state);
  return (
    <form action={formAction} className="space-y-4" data-testid="social-defaults-form">
      <FormErrorAlert state={state} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">Channels ticked by default per content type</caption>
          <thead>
            <tr className="border-b border-border text-left">
              <th scope="col" className="py-2 pr-4 font-medium">
                Content type
              </th>
              {columns.map((column) => (
                <th key={column.channel} scope="col" className="px-3 py-2 text-center font-medium">
                  {column.label}
                </th>
              ))}
              <th scope="col" className="py-2 pl-3 font-medium">
                Posting
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.type} className="border-b border-border last:border-0">
                <th scope="row" className="py-3 pr-4 text-left font-medium text-foreground">
                  {row.label}
                </th>
                {columns.map((column) => {
                  const id = `default-${row.type}-${column.channel}`;
                  return (
                    <td key={column.channel} className="px-3 py-3 text-center">
                      {row.channels.includes(column.channel) ? (
                        <>
                          <label htmlFor={id} className="sr-only">
                            {`${column.label} for ${row.label.toLowerCase()}`}
                          </label>
                          <input
                            id={id}
                            type="checkbox"
                            name={`${row.type}[]`}
                            value={column.channel}
                            defaultChecked={row.checked.includes(column.channel)}
                            disabled={!canEdit}
                            className="size-5 accent-[var(--brand-navy)]"
                          />
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          <span aria-hidden="true">–</span>
                          <span className="sr-only">Not available</span>
                        </span>
                      )}
                    </td>
                  );
                })}
                <td className="py-3 pl-3">
                  <Link href={`/admin/settings/modules#flag-${row.switchKey}`} className="inline-flex items-center gap-2 underline-offset-2 hover:underline">
                    <StatusBadge tone={row.switchOn ? "success" : "neutral"} size="sm">
                      {row.switchOn ? "On" : "Off"}
                    </StatusBadge>
                    <span className="sr-only">{`Switch for ${row.label.toLowerCase()} on Modules`}</span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit ? <SubmitButton pendingLabel="Saving...">Save defaults</SubmitButton> : <p className="text-sm text-muted-foreground">Changing the defaults needs the settings permission.</p>}
    </form>
  );
}
