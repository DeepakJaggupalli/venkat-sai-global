import { ExternalLink, RotateCcw, XCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SocialPostStatus } from "@/db/schema/social-posts";
import { cancelSocialPostAction, retrySocialPostAction } from "@/modules/social/actions";
import type { SocialLogItem } from "@/modules/social/queries";
import { SOCIAL_CHANNEL_LABELS, SOCIAL_SOURCE_LABELS, SOCIAL_STATUS_LABELS, SOCIAL_STATUS_TONES, socialItemAdminHref } from "@/modules/social/rules";

const RETRYABLE: SocialPostStatus[] = ["failed", "skipped", "cancelled"];
const CANCELLABLE: SocialPostStatus[] = ["queued", "failed"];

const ACTION_LABELS = { post: null, url_updated: "Page published or changed", url_deleted: "Page removed" } as const;

function TimeCell({ row, timeZone }: { row: SocialLogItem; timeZone: string }) {
  if (row.postedAt) return <DateText value={row.postedAt} mode="datetime" timeZone={timeZone} />;
  if (row.status === "queued") {
    return (
      <span>
        Next try <DateText value={row.nextAttemptAt} mode="datetime" timeZone={timeZone} />
      </span>
    );
  }
  return <DateText value={row.updatedAt} mode="datetime" timeZone={timeZone} />;
}

/** The Posted to log: one row per item and channel, with Retry and Cancel for staff with content.publish. */
export function SocialPostsTable({ rows, canPublish, timeZone, footer }: { rows: SocialLogItem[]; canPublish: boolean; timeZone: string; footer?: ReactNode }) {
  return (
    <DataTable
      caption="Posted to log"
      rows={rows}
      getRowId={(r) => r.id}
      footer={footer}
      columns={[
        {
          id: "item",
          header: "Item",
          primary: true,
          cell: (r) => {
            const href = socialItemAdminHref(r.sourceType, r.sourceId);
            const action = ACTION_LABELS[r.action];
            return (
              <div className="min-w-0 space-y-0.5">
                {href ? (
                  <Link href={href} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                    {r.title}
                  </Link>
                ) : (
                  <span className="font-medium">{r.title}</span>
                )}
                <p className="text-xs text-muted-foreground">
                  {SOCIAL_SOURCE_LABELS[r.sourceType]}
                  {action ? `, ${action}` : ""}
                </p>
              </div>
            );
          },
        },
        { id: "channel", header: "Channel", nowrap: true, cell: (r) => SOCIAL_CHANNEL_LABELS[r.channel] },
        {
          id: "status",
          header: "Status",
          cell: (r) => (
            <StatusBadge tone={SOCIAL_STATUS_TONES[r.status]} size="sm">
              {SOCIAL_STATUS_LABELS[r.status]}
            </StatusBadge>
          ),
        },
        {
          id: "link",
          header: "Link",
          cell: (r) =>
            r.externalUrl && /^https:\/\//i.test(r.externalUrl) ? (
              <a
                href={r.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-teal-strong underline-offset-4 hover:underline"
              >
                Open post
                <ExternalLink aria-hidden className="size-3.5" />
                <span className="sr-only"> on {SOCIAL_CHANNEL_LABELS[r.channel]} (opens in a new tab)</span>
              </a>
            ) : (
              <span className="text-muted-foreground">None</span>
            ),
        },
        { id: "reason", header: "Reason", cell: (r) => (r.error ? <span className="text-sm">{r.error}</span> : <span className="text-muted-foreground">None</span>) },
        { id: "tries", header: "Tries", align: "right", cell: (r) => r.attempts },
        { id: "time", header: "Time", cell: (r) => <TimeCell row={r} timeZone={timeZone} /> },
        ...(canPublish
          ? [
              {
                id: "actions",
                header: "Actions",
                cell: (r: SocialLogItem) => (
                  <div className="flex flex-wrap gap-2">
                    {RETRYABLE.includes(r.status) ? (
                      <ActionButton action={retrySocialPostAction.bind(null, { id: r.id })} icon={<RotateCcw aria-hidden />}>
                        Retry<span className="sr-only"> {r.title} on {SOCIAL_CHANNEL_LABELS[r.channel]}</span>
                      </ActionButton>
                    ) : null}
                    {CANCELLABLE.includes(r.status) ? (
                      <ActionButton
                        action={cancelSocialPostAction.bind(null, { id: r.id })}
                        icon={<XCircle aria-hidden />}
                        variant="ghost"
                        confirm={{ title: "Cancel this post?", description: "It will not be sent. You can press Retry later to send it after all.", confirmLabel: "Cancel post" }}
                      >
                        Cancel<span className="sr-only"> {r.title} on {SOCIAL_CHANNEL_LABELS[r.channel]}</span>
                      </ActionButton>
                    ) : null}
                  </div>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}
