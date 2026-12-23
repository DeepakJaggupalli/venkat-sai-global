import { ExternalLink } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import type { ScopeSummary } from "@/modules/public-text/queries";
import { scopeHref } from "@/modules/public-text/scopes";

/**
 * The editable pages of one kind: label, public link, texts changed and drafts waiting, and the link to edit them.
 * `switchedOff`: scopes whose own switch is off (the page shows its original text until it is on again).
 */
export function PublicTextScopeTable({ items, caption, switchedOff }: { items: ScopeSummary[]; caption: string; switchedOff?: ReadonlySet<string> }) {
  if (!items.length) return <EmptyState variant="plain" size="sm" title="No pages of this kind." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border text-xs text-muted-foreground uppercase">
          <tr>
            <th scope="col" className="py-2 pe-4 font-medium">
              Page
            </th>
            <th scope="col" className="py-2 pe-4 font-medium">
              On the website
            </th>
            <th scope="col" className="py-2 pe-4 text-end font-medium">
              Texts changed
            </th>
            <th scope="col" className="py-2 pe-4 text-end font-medium">
              Drafts waiting
            </th>
            <th scope="col" className="py-2 font-medium">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map(({ entry, changed, drafts }) => (
            <tr key={entry.scope} data-testid="public-text-scope" data-scope={entry.scope}>
              <td className="py-3 pe-4 align-top">
                <span className="font-medium text-foreground">{entry.label}</span>
                {entry.note ? <p className="mt-1 max-w-md text-xs text-muted-foreground">{entry.note}</p> : null}
                {switchedOff?.has(entry.scope) ? (
                  <p className="mt-1">
                    <StatusBadge tone="warning" size="sm">
                      Switched off: visitors see the original text
                    </StatusBadge>
                  </p>
                ) : null}
              </td>
              <td className="py-3 pe-4 align-top">
                <a href={entry.path} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-teal-strong underline-offset-4 hover:underline">
                  {entry.path}
                  <ExternalLink aria-hidden="true" className="size-3" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </td>
              <td className="py-3 pe-4 text-end align-top tabular-nums">{changed}</td>
              <td className="py-3 pe-4 text-end align-top">
                {drafts ? (
                  <StatusBadge tone="warning" size="sm">
                    {drafts} waiting
                  </StatusBadge>
                ) : (
                  <span className="text-muted-foreground">None</span>
                )}
              </td>
              <td className="py-3 text-end align-top">
                <Link href={scopeHref(entry.scope)} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                  Edit text<span className="sr-only"> of {entry.label}</span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
