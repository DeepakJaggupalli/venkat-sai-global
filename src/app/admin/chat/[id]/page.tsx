import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { AutoRefresh } from "@/components/analytics-dashboard/auto-refresh";
import { LIVE_CHAT_STATUS_TONE } from "@/components/live-chat/admin/chat-list";
import { LiveChatReplyBox } from "@/components/live-chat/admin/reply-box";
import { DEFAULT_MESSAGES_LABELS } from "@/components/messages/labels";
import { ThreadView } from "@/components/messages/thread-view";
import { DateText } from "@/components/shared/date-text";
import { MaskedValue } from "@/components/shared/masked-value";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { assignLiveChatToMeAction, closeLiveChatAction, revealLiveChatPhoneAction, suggestOfflineHelpAction } from "@/modules/live-chat/actions";
import { getLiveChatDetail } from "@/modules/live-chat/queries";
import {
  clampPollSeconds,
  isSystemLine,
  LIVE_CHAT_ADMIN_PATH,
  LIVE_CHAT_CLOSE_REASON_LABELS,
  LIVE_CHAT_LOCALE_LABELS,
  LIVE_CHAT_MANAGE_PERMISSION,
  LIVE_CHAT_STAFF_CLOSE_REASONS,
  LIVE_CHAT_SYSTEM_LABELS,
  LIVE_CHAT_TAB_LABELS,
  LIVE_CHAT_VIEW_PERMISSION,
} from "@/modules/live-chat/rules";
import { markLiveChatSeen, touchChatPresence } from "@/modules/live-chat/service";
import type { ThreadMessageView } from "@/modules/operations/threads-queries";
import { getSetting } from "@/modules/settings";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Website chat" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOSE_OPTIONS = LIVE_CHAT_STAFF_CLOSE_REASONS.map((value) => ({ value, label: LIVE_CHAT_CLOSE_REASON_LABELS[value] }));
const LABELS = { ...DEFAULT_MESSAGES_LABELS, conversation: "Chat messages", staffBadge: "Staff", systemMessage: "Chat note", noMessagesYet: "No messages yet." };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words text-foreground">{children}</dd>
    </div>
  );
}

/**
 * One website chat: the conversation (the messages module's bubble list), the reply box, and Close, Assign to me,
 * Suggest WhatsApp and Suggest a call back. The visitor's number is masked until a logged reveal.
 */
export default async function WebsiteChatDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("site.live_chat");
  const ctx = await requireStaff(LIVE_CHAT_VIEW_PERMISSION);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const detail = await getLiveChatDetail(ctx, id);
  if (!detail) notFound();
  await Promise.all([touchChatPresence(ctx), markLiveChatSeen(ctx, id)]);
  const [pollSeconds, callbacksOn] = await Promise.all([getSetting("live_chat.poll_seconds"), featureOn("site.callbacks")]);
  const canManage = staffCan(ctx, LIVE_CHAT_MANAGE_PERMISSION);
  const canReveal = staffCan(ctx, "candidates.view_contact");
  const active = detail.status !== "closed";

  const messages: ThreadMessageView[] = detail.messages.map((m) => ({
    id: m.id,
    authorUserId: m.sender === "staff" ? m.staffUserId : null,
    authorName: m.sender === "visitor" ? (detail.visitorName ?? "Visitor") : (m.staffName ?? "Office staff"),
    isOwn: m.sender === "staff" && m.staffUserId === ctx.user.id,
    isSystem: m.sender === "system",
    removed: false,
    body: m.sender === "system" && isSystemLine(m.body) ? LIVE_CHAT_SYSTEM_LABELS[m.body] : m.body,
    attachments: [],
    createdAt: m.createdAt,
  }));
  const staffIds = new Set(detail.messages.flatMap((m) => (m.sender === "staff" && m.staffUserId ? [m.staffUserId] : [])));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Website chat · ${LIVE_CHAT_LOCALE_LABELS[detail.locale] ?? detail.locale}`}
        title={detail.code}
        status={<StatusBadge tone={LIVE_CHAT_STATUS_TONE[detail.status]}>{LIVE_CHAT_TAB_LABELS[detail.status]}</StatusBadge>}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Website chat", href: LIVE_CHAT_ADMIN_PATH }, { label: detail.code }]}
        meta={active ? <span className="text-sm text-muted-foreground">{detail.assignedToMe ? "Assigned to you" : detail.assigneeName ? `Assigned to ${detail.assigneeName}` : "Not assigned"}</span> : null}
        actions={active ? <AutoRefresh intervalMs={clampPollSeconds(pollSeconds) * 1000} asOf={new Date().toISOString()} /> : null}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="Conversation" headingLevel="h2">
            <ThreadView messages={messages} staffUserIds={staffIds} labels={LABELS} />
          </SectionCard>
          {active && canManage ? (
            <SectionCard title="Reply" headingLevel="h2" description="The visitor sees your reply in their chat window. Write in their language when you can.">
              <LiveChatReplyBox chatId={detail.id} />
            </SectionCard>
          ) : null}
          {!active ? (
            <p className="text-sm text-muted-foreground">
              Closed <DateText value={detail.closedAt} mode="datetime" />
              {detail.closedReason ? `: ${LIVE_CHAT_CLOSE_REASON_LABELS[detail.closedReason]}` : ""}
              {detail.closedByName ? ` by ${detail.closedByName}` : ""}. Closed chats are deleted after the days set in Settings, Website chat.
            </p>
          ) : null}
        </div>

        <aside className="space-y-6" aria-label="About this chat">
          <SectionCard title="Visitor" headingLevel="h2">
            <dl className="space-y-3">
              <Row label="Name">{detail.visitorName ?? "Not given"}</Row>
              <Row label="Mobile number">
                {detail.phoneMasked ? (
                  canReveal ? (
                    <MaskedValue masked={detail.phoneMasked} label="mobile number" kind="phone" onReveal={revealLiveChatPhoneAction.bind(null, { id: detail.id })} />
                  ) : (
                    <>
                      {detail.phoneMasked} <span className="text-muted-foreground">(seeing the number needs the contact details permission)</span>
                    </>
                  )
                ) : (
                  "Not shared"
                )}
              </Row>
              {detail.phoneMasked ? <Row label="Consent">Agreed to be phoned or messaged about this chat (privacy notice {detail.privacyNoticeVersion ?? "version not recorded"})</Row> : null}
              <Row label="Language">{LIVE_CHAT_LOCALE_LABELS[detail.locale] ?? detail.locale}</Row>
              <Row label="Started on page">{detail.pagePath ?? "Not recorded"}</Row>
              <Row label="Started">
                <DateText value={detail.createdAt} mode="datetime" />
              </Row>
              <Row label="Visitor last saw replies">{detail.visitorSeenAt ? <DateText value={detail.visitorSeenAt} mode="datetime" /> : "Not yet"}</Row>
            </dl>
          </SectionCard>

          {active && canManage ? (
            <SectionCard title="Next steps" headingLevel="h2">
              <ul className="space-y-3 text-sm">
                {!detail.assignedToMe ? (
                  <li>
                    <ActionButton action={assignLiveChatToMeAction.bind(null, { id: detail.id })} testId="live-chat-assign-me">
                      Assign to me
                    </ActionButton>
                  </li>
                ) : null}
                <li className="space-y-1">
                  <ActionButton action={suggestOfflineHelpAction.bind(null, { id: detail.id, kind: "whatsapp" })} testId="live-chat-suggest-whatsapp">
                    Suggest WhatsApp
                  </ActionButton>
                  <p className="text-muted-foreground">The visitor sees a line with a WhatsApp button.</p>
                </li>
                {callbacksOn ? (
                  <li className="space-y-1">
                    <ActionButton action={suggestOfflineHelpAction.bind(null, { id: detail.id, kind: "call_back" })} testId="live-chat-suggest-callback">
                      Suggest a call back
                    </ActionButton>
                    <p className="text-muted-foreground">The visitor sees a line with a Request a call back button.</p>
                  </li>
                ) : null}
                <li>
                  <ActionDialog
                    title="Close this chat"
                    description="The visitor sees that the office closed the chat and can start a new one."
                    trigger={
                      <Button variant="outline" size="sm" data-testid="live-chat-close">
                        Close the chat
                      </Button>
                    }
                  >
                    <ActionForm
                      action={closeLiveChatAction}
                      hidden={{ id: detail.id }}
                      fields={[{ name: "reason", label: "Why is it closed?", kind: "select", required: true, options: CLOSE_OPTIONS }]}
                      submitLabel="Close the chat"
                      pendingLabel="Closing…"
                    />
                  </ActionDialog>
                </li>
              </ul>
            </SectionCard>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
