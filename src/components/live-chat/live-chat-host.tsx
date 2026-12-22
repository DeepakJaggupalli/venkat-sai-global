import "server-only";

import { whatsappHref } from "@/config/contact";
import { LIVE_CHAT_MESSAGE_MAX, LIVE_CHAT_NAME_MAX } from "@/db/schema/live-chats";
import { getPublicLocale } from "@/i18n/server";
import { canonicalCallbackPath } from "@/modules/callbacks/i18n";
import { chatLocaleOf, chatT, chatWhatsappMessage, liveChatLabels } from "@/modules/live-chat/i18n";
import { clampKeepDays, clampPollSeconds } from "@/modules/live-chat/rules";
import type { LiveChatClientConfig } from "@/modules/live-chat/types";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { LiveChatWidget } from "./live-chat-widget";

/**
 * The website chat button (site.live_chat; the public layout renders this only while the switch is on). Loads the
 * labels in the visitor's language, the greeting and the offline choices; availability and messages are fetched by
 * the window when it opens. No analytics or tracking in the chat.
 */
export async function LiveChatHost({ whatsappE164, aboveWhatsapp }: { whatsappE164: string; aboveWhatsapp: boolean }) {
  const [on, publicLocale, settings] = await Promise.all([enabledFeatures(), getPublicLocale(), getSettings(["live_chat.greeting", "live_chat.poll_seconds", "live_chat.keep_days"])]);
  if (!on.has("site.live_chat")) return null;
  const locale = chatLocaleOf(publicLocale);
  const t = chatT(locale);
  const config: LiveChatClientConfig = {
    locale,
    labels: liveChatLabels(t, { greeting: settings["live_chat.greeting"] ?? "", keepDays: clampKeepDays(settings["live_chat.keep_days"]), messageMax: LIVE_CHAT_MESSAGE_MAX }),
    pollSeconds: clampPollSeconds(settings["live_chat.poll_seconds"]),
    offerOfflineHelp: on.has("site.live_chat_offline_help"),
    whatsappHref: whatsappHref(chatWhatsappMessage(t), whatsappE164),
    callbackHref: on.has("site.callbacks") ? canonicalCallbackPath(locale) : null,
    hoursHref: on.has("site.live_chat_hours") ? "/contact" : null,
    privacyHref: "/legal/privacy-policy",
    messageMax: LIVE_CHAT_MESSAGE_MAX,
    nameMax: LIVE_CHAT_NAME_MAX,
    aboveWhatsapp,
  };
  return <LiveChatWidget config={config} />;
}
