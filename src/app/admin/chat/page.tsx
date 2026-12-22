import { MessagesSquare } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AutoRefresh } from "@/components/analytics-dashboard/auto-refresh";
import { ChatAvailabilitySwitch } from "@/components/live-chat/admin/availability-switch";
import { LiveChatList } from "@/components/live-chat/admin/chat-list";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { SectionCard } from "@/components/shared/section-card";
import { parsePage, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { countAvailableAgents, countLiveChatTabs, getMyChatAgent, listLiveChats } from "@/modules/live-chat/queries";
import { clampPollSeconds, clampPresenceMinutes, LIVE_CHAT_ADMIN_PATH, LIVE_CHAT_MANAGE_PERMISSION, LIVE_CHAT_TAB_LABELS, LIVE_CHAT_TABS, LIVE_CHAT_VIEW_PERMISSION, type LiveChatTab } from "@/modules/live-chat/rules";
import { parseLiveChatTab } from "@/modules/live-chat/schemas";
import { touchChatPresence } from "@/modules/live-chat/service";
import { getSettings } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Website chat" };

const EMPTY: Record<LiveChatTab, { title: string; description: string }> = {
  waiting: { title: "Nobody is waiting", description: "New chats from the website chat button wait here until someone from the office replies." },
  open: { title: "No open chats", description: "Chats move here after the first reply from the office." },
  closed: { title: "No closed chats", description: "Closed chats stay here for the days set in Settings, Website chat, then they are deleted." },
};

function tabHref(tab: LiveChatTab): string {
  return `${LIVE_CHAT_ADMIN_PATH}?tab=${tab}`;
}

/**
 * Website chat inbox: visitors who wrote from the chat button. Staff answer every message themselves (no automatic
 * replies). The page refreshes every few seconds (Settings, Website chat) and keeps an available staff member counted.
 */
export default async function WebsiteChatPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("site.live_chat");
  const ctx = await requireStaff(LIVE_CHAT_VIEW_PERMISSION);
  const canManage = staffCan(ctx, LIVE_CHAT_MANAGE_PERMISSION);
  await touchChatPresence(ctx);
  const raw = await searchParams;
  const [counts, settings, me, availableNow] = await Promise.all([
    countLiveChatTabs(ctx),
    getSettings(["live_chat.poll_seconds", "live_chat.presence_minutes"]),
    getMyChatAgent(ctx.user.id),
    countAvailableAgents(),
  ]);
  const tab: LiveChatTab = parseLiveChatTab(raw) ?? (counts.waiting > 0 || counts.open === 0 ? "waiting" : "open");
  const result = await listLiveChats(ctx, tab, parsePage(raw, { defaultSize: 25 }));
  const pollSeconds = clampPollSeconds(settings["live_chat.poll_seconds"]);
  const presenceMinutes = clampPresenceMinutes(settings["live_chat.presence_minutes"]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Website chat"
        description="People who wrote from the chat button on the website, in English, Hindi or Telugu. Every reply is written by a person from the office. Never promise a job, a visa or a date, and never ask for money."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Website chat" }]}
        actions={<AutoRefresh intervalMs={pollSeconds * 1000} asOf={new Date().toISOString()} />}
      />
      <SectionCard title="Your availability" headingLevel="h2">
        <div className="space-y-3">
          {canManage ? <ChatAvailabilitySwitch available={me.available} presenceMinutes={presenceMinutes} /> : <p className="text-sm text-muted-foreground">Answering chats needs the permission to manage support.</p>}
          <p className="text-sm text-muted-foreground">
            {availableNow === 0
              ? "Nobody is available now: the chat button tells visitors to leave a message and offers WhatsApp and a call back (when switched on)."
              : `${availableNow} ${availableNow === 1 ? "staff member is" : "staff members are"} available now.`}{" "}
            Greeting, refresh time and how long chats are kept: <Link href="/admin/settings#group-website-chat" className="font-medium text-teal-strong underline underline-offset-4">Settings, Website chat</Link>.
          </p>
        </div>
      </SectionCard>
      <LinkTabs label="Website chat views" activeHref={tabHref(tab)} items={LIVE_CHAT_TABS.map((t) => ({ href: tabHref(t), label: LIVE_CHAT_TAB_LABELS[t], count: counts[t] }))} />
      {result.items.length ? (
        <div className="space-y-4">
          <LiveChatList items={result.items} canManage={canManage} />
          <Pagination pathname={LIVE_CHAT_ADMIN_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="chats" />
        </div>
      ) : (
        <EmptyState icon={<MessagesSquare />} title={EMPTY[tab].title} description={EMPTY[tab].description} />
      )}
    </div>
  );
}
