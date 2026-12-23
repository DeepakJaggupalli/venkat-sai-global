import "server-only";

import { Send } from "lucide-react";

import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";
import { getT } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { featureOff } from "@/modules/settings/feature-gate";
import { loadBotCredentials } from "@/modules/telegram-alerts/credentials";

/**
 * "Get job alerts on Telegram": opens our job alerts bot (t.me/<bot>) in Telegram, where the worker presses Start.
 * Renders nothing while telegram_alerts.links (or its parent telegram_alerts.bot) is off or no bot is connected.
 * Words from worker-telegram in the saved language (en/hi/te). Only the bot's public username reaches the page.
 */
export async function TelegramAlertsLink({ className }: { className?: string }) {
  if (await featureOff("telegram_alerts.links")) return null;
  const credentials = await loadBotCredentials();
  if (!credentials) return null;
  const t = await getT("worker-telegram");
  const hintId = "telegram-alerts-link-hint";
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4", className)} data-testid="telegram-alerts-link">
      <a
        href={`https://t.me/${encodeURIComponent(credentials.botUsername)}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-describedby={hintId}
        className={cn(CONTACT_BUTTON_STYLES.outline, "w-full sm:w-auto")}
      >
        <Send aria-hidden="true" className="size-4 text-teal-strong" />
        {t("link.text")}
        <span className="sr-only"> ({t("link.opens")})</span>
      </a>
      <p id={hintId} className="text-sm text-muted-foreground">
        {t("link.hint")}
      </p>
    </div>
  );
}
