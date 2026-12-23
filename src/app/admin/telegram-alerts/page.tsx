import { CircleCheck, CirclePause, CirclePlay, Settings2, TriangleAlert, Unplug } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { disconnectTelegramBotAction } from "@/modules/telegram-alerts/actions";
import { latestAlertFailure, loadTelegramAlertsOverview } from "@/modules/telegram-alerts/queries";
import { loadBotStatus } from "@/modules/telegram-alerts/service";

import { staffTimeZone } from "../pipeline/_shared/server";
import { setFlagEnabledAction } from "../settings/modules/actions";
import { ConnectBotForm } from "./_components/connect-bot-form";
import { SubscriberTables } from "./_components/subscriber-tables";

export const metadata: Metadata = { title: "Telegram job alerts" };

const SETTINGS_HREF = "/admin/settings#group-telegram-job-alerts";

/**
 * Telegram job alerts (content.view): connect the bot (settings.manage), its state, Pause all sending / Resume
 * (telegram_alerts.sending through setFlagEnabledAction, settings.flags), subscriber counts by status, trade and
 * country, and the alerts of the last 24 hours. Never a chat id, never the token.
 */
export default async function TelegramAlertsPage() {
  await requireFeature("telegram_alerts.bot");
  const ctx = await requireStaff("content.view");
  const timeZone = staffTimeZone(ctx);
  const [status, overview, failure, on, cap] = await Promise.all([loadBotStatus(), loadTelegramAlertsOverview(), latestAlertFailure(), enabledFeatures(), getSetting("telegram_alerts.daily_cap")]);
  const canManage = staffCan(ctx, "settings.manage");
  const canFlags = staffCan(ctx, "settings.flags");
  const sending = on.has("telegram_alerts.sending");
  const total = overview.byStatus.setting_up + overview.byStatus.active + overview.byStatus.stopped + overview.byStatus.blocked;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Telegram job alerts"
        description="Workers open our Telegram bot, press Start and pick a language, trades and countries. Each new matching requirement poster or job is sent to them with its link. Typing stop ends it. Nobody who has not pressed Start is ever messaged."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Telegram job alerts" }]}
      />

      <SectionCard title="Bot" description="A bot of our own from @BotFather in Telegram. It can be the same bot as the channel posting of Post everywhere; its webhook then belongs to these alerts.">
        <div className="space-y-4">
          {status.connected ? (
            <div className="space-y-3" data-testid="telegram-alerts-state">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <StatusBadge tone="success" size="sm">
                  Connected
                </StatusBadge>
                <span>
                  as{" "}
                  <a href={`https://t.me/${encodeURIComponent(status.botUsername)}`} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-strong underline-offset-2 hover:underline">
                    @{status.botUsername}
                    <span className="sr-only"> (opens Telegram)</span>
                  </a>
                </span>
              </p>
              {status.webhook === "ok" ? (
                <p className="flex items-center gap-2 text-sm text-success-strong">
                  <CircleCheck aria-hidden="true" className="size-4" />
                  Webhook OK: Telegram sends the workers&apos; messages to this website.
                  {status.pendingUpdates ? <span className="text-muted-foreground"> {status.pendingUpdates} waiting.</span> : null}
                </p>
              ) : (
                <Callout tone="warning" title={status.webhook === "other" ? "Webhook points somewhere else" : "Telegram did not answer"}>
                  {status.webhook === "other"
                    ? "Telegram sends this bot's messages to another address (another website or tool uses the same bot). Connect the bot again to bring them here."
                    : "The webhook could not be checked just now. Reload the page in a minute."}
                </Callout>
              )}
              {status.lastError ? (
                <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                  <TriangleAlert aria-hidden="true" className="size-4 text-warning-strong" />
                  <span>
                    Last problem Telegram reported (<DateText value={status.lastError.at} mode="datetime" timeZone={timeZone} />):
                  </span>
                  <span>{status.lastError.message}</span>
                </p>
              ) : null}
            </div>
          ) : (
            <Callout tone="info" title="No bot connected">
              The bot stays off until its token is saved here. Until then the bot does not answer, nothing is sent and the Get job alerts on Telegram links stay hidden.
            </Callout>
          )}

          {canManage ? (
            <div className="space-y-4">
              <ConnectBotForm connected={status.connected} />
              {status.connected ? (
                <ActionButton
                  action={disconnectTelegramBotAction.bind(null, {})}
                  variant="outline"
                  icon={<Unplug aria-hidden="true" />}
                  testId="telegram-alerts-disconnect"
                  confirm={{
                    title: "Disconnect the bot?",
                    description: "The bot stops answering and no alerts are sent. Workers' choices are kept, so alerts start again when the bot is connected again.",
                    confirmLabel: "Disconnect",
                    destructive: true,
                  }}
                >
                  Disconnect the bot
                </ActionButton>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Connecting and disconnecting the bot needs the Manage settings permission.</p>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="Sending"
        description={`Each worker gets at most ${cap} alert${cap === 1 ? "" : "s"} a day; more are not sent (they can still see every job on the website).`}
        action={
          <Link href={SETTINGS_HREF} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-strong underline-offset-2 hover:underline">
            <Settings2 aria-hidden="true" className="size-4" />
            Daily limit and trades
          </Link>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge tone={sending ? "success" : "warning"} size="sm">
            {sending ? "Sending" : "Paused"}
          </StatusBadge>
          <span className="text-sm text-muted-foreground">
            New requirement posters: {on.has("telegram_alerts.requirements") ? "on" : "off"} · New jobs: {on.has("telegram_alerts.jobs") ? "on" : "off"} (switches in{" "}
            <Link href="/admin/settings/modules#flag-telegram_alerts.requirements" className="font-medium text-teal-strong underline-offset-2 hover:underline">
              Modules
            </Link>
            )
          </span>
          {canFlags ? (
            <ActionButton
              action={setFlagEnabledAction.bind(null, { key: "telegram_alerts.sending", enabled: !sending })}
              variant={sending ? "outline" : "default"}
              icon={sending ? <CirclePause aria-hidden="true" /> : <CirclePlay aria-hidden="true" />}
              testId="telegram-alerts-pause"
              confirm={
                sending
                  ? { title: "Pause all sending?", description: "No alerts are sent until you resume. Jobs published meanwhile are not sent later. The bot keeps answering.", confirmLabel: "Pause" }
                  : undefined
              }
            >
              {sending ? "Pause all sending" : "Resume sending"}
            </ActionButton>
          ) : null}
        </div>
      </SectionCard>

      <section aria-labelledby="telegram-alerts-counts" className="space-y-4">
        <h2 id="telegram-alerts-counts" className="font-heading text-lg font-semibold text-foreground">
          Workers and alerts
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Getting alerts" value={overview.byStatus.active} hint={`${total} pressed Start in all`} />
          <StatCard label="Still choosing" value={overview.byStatus.setting_up} />
          <StatCard label="Stopped" value={overview.byStatus.stopped} hint="Typed stop" />
          <StatCard label="Blocked the bot" value={overview.byStatus.blocked} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Alerts sent, last 24 hours" value={overview.last24h.sent} />
          <StatCard label="Over the daily limit, last 24 hours" value={overview.last24h.capped} hint="Not sent" />
          <StatCard label="Failed, last 24 hours" value={overview.last24h.failed} />
        </div>
        {failure ? (
          <p className="text-sm text-muted-foreground">
            Latest failure (<DateText value={failure.at} mode="datetime" timeZone={timeZone} />): {failure.error}
          </p>
        ) : null}
        <SubscriberTables overview={overview} />
        <p className="text-xs text-muted-foreground">
          Only the Telegram chat number is kept, never a name, username or message. Alert records are deleted after 90 days and workers who stopped or blocked the bot after 30 days.
        </p>
      </section>
    </div>
  );
}
