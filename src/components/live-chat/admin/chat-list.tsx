import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { Button } from "@/components/ui/button";
import type { LiveChatStatus } from "@/db/schema/live-chats";
import { assignLiveChatToMeAction } from "@/modules/live-chat/actions";
import { LIVE_CHAT_CLOSE_REASON_LABELS, LIVE_CHAT_LOCALE_LABELS, LIVE_CHAT_TAB_LABELS, liveChatAdminHref } from "@/modules/live-chat/rules";
import type { LiveChatListItem } from "@/modules/live-chat/types";

export const LIVE_CHAT_STATUS_TONE: Record<LiveChatStatus, Tone> = { waiting: "warning", open: "info", closed: "neutral" };

/** One page of the website chat inbox: code, status, unread marker (as text), language, page and who has it. */
export function LiveChatList({ items, canManage }: { items: LiveChatListItem[]; canManage: boolean }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="live-chat-list">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 p-4" data-testid="live-chat-row">
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-2">
              <Link href={liveChatAdminHref(item.id)} className="font-medium text-foreground underline-offset-4 hover:underline">
                {item.code}
              </Link>
              <StatusBadge size="sm" tone={LIVE_CHAT_STATUS_TONE[item.status]}>
                {LIVE_CHAT_TAB_LABELS[item.status]}
              </StatusBadge>
              {item.unread ? (
                <StatusBadge size="sm" tone="danger">
                  New message
                </StatusBadge>
              ) : null}
            </p>
            <p className="text-sm text-foreground">
              {item.visitorName ?? "Name not given"}
              <span className="text-muted-foreground">
                {" "}
                · {LIVE_CHAT_LOCALE_LABELS[item.locale] ?? item.locale}
                {item.hasPhone ? " · shared a phone number" : ""}
              </span>
            </p>
            <p className="text-sm text-muted-foreground">
              {item.status === "closed" ? (
                <>
                  Closed <DateText value={item.closedAt} mode="datetime" />
                  {item.closedReason ? `: ${LIVE_CHAT_CLOSE_REASON_LABELS[item.closedReason]}` : ""}
                </>
              ) : (
                <>
                  Started <DateText value={item.createdAt} mode="datetime" />
                  {item.lastVisitorMessageAt ? (
                    <>
                      {" "}
                      · last visitor message <DateText value={item.lastVisitorMessageAt} mode="datetime" />
                    </>
                  ) : null}
                  {` · ${item.assignedToMe ? "Assigned to you" : item.assigneeName ? `Assigned to ${item.assigneeName}` : "Not assigned"}`}
                </>
              )}
            </p>
            {item.pagePath ? <p className="text-xs break-all text-muted-foreground">From the page {item.pagePath}</p> : null}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={liveChatAdminHref(item.id)}>
                Open<span className="sr-only"> {item.code}</span>
              </Link>
            </Button>
            {canManage && item.status !== "closed" && !item.assignedToMe ? (
              <ActionButton action={assignLiveChatToMeAction.bind(null, { id: item.id })} testId="live-chat-assign-me">
                Assign to me<span className="sr-only"> {item.code}</span>
              </ActionButton>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
