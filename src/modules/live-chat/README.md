# Website chat (`src/modules/live-chat`)

Switches: `site.live_chat` (button, API, inbox, nav "Website chat"), `site.live_chat_offline_help` (WhatsApp and call
back offers while nobody is available), `site.live_chat_hours` (needs `site.office_hours`: no new chats outside office
hours), `ops.live_chat_alerts` (in-app alert `live_chat.started`). Tables `live_chats`, `live_chat_messages`,
`live_chat_agents` (schema `src/db/schema/live-chats.ts`, migration 0027). Settings group "Website chat":
`live_chat.greeting`, `live_chat.presence_minutes`, `live_chat.poll_seconds`, `live_chat.keep_days`.

People only: every reply is typed by a staff member. No automatic answers, no bots, no AI.

## Flow

- The public layout renders `<LiveChatHost />` (`src/components/live-chat/live-chat-host.tsx`) while `site.live_chat`
  is on: a server component that builds the labels in the visitor's language (worker-chat namespace; Odia and Arabic
  visitors see English), the greeting and the offline links, and renders the client window
  (`live-chat-widget.tsx`, a labelled modal dialog above the floating WhatsApp button).
- The window talks to `GET/POST /api/v1/chat` and `POST /api/v1/chat/close`. It polls every `live_chat.poll_seconds`
  only while it is open, the chat is active and the tab is visible.
- Staff answer in `/admin/chat` (support.view to read; support.manage to reply, close, assign and use the
  "Available for chat" switch). The inbox refreshes on the same interval and keeps the staff member's presence.

## Public API

| File | Exports |
|---|---|
| `rules.ts` (client-safe) | `chatAvailability`, `safePagePath`, `isUnreadForStaff`, `lastActivity`, clamps, `LIVE_CHAT_*` paths, limits, labels, `LIVE_CHAT_SYSTEM_LINES`, `liveChatAdminHref` |
| `schemas.ts` (client-safe) | `chatStartSchema`, `chatSendSchema`, `chatPostSchema`, `chatPollSchema`, staff schemas, `parseLiveChatTab` |
| `types.ts` | `VisitorChatState`, `ChatApiErrorCode`, `LiveChatListItem`, `LiveChatDetail`, `LiveChatLabels`, `LiveChatClientConfig` |
| `token.ts` (server-only) | `readChatToken`, `ensureChatToken`, `chatTokenHash` |
| `i18n.ts` (server-only) | `chatLocaleOf`, `chatT`, `liveChatLabels`, `chatWhatsappMessage` |
| `queries.ts` (server-only) | `getChatAvailability`, `countAvailableAgents`, `getMyChatAgent`, `findVisitorChat`, `getVisitorChatState`, `countLiveChatTabs`, `listLiveChats`, `getLiveChatDetail` |
| `service.ts` (server-only) | visitor: `startVisitorChat`, `sendVisitorMessage`, `closeVisitorChat`, `markVisitorSeen`; staff: `replyToLiveChat`, `suggestOfflineHelp`, `closeLiveChat`, `assignLiveChatToMe`, `setChatAvailability`, `touchChatPresence`, `markLiveChatSeen`, `revealLiveChatPhone`; task: `purgeLiveChats` |
| `actions.ts` (`"use server"`) | inbox actions (reply, suggest, close, assign, availability, reveal number) |
| `tasks.ts` | `live_chat.purge` (1440 min, no switch: privacy deletion) |

## Rules

- **Availability:** online while any staff member has "Available for chat" on and opened the inbox within
  `live_chat.presence_minutes`; otherwise away (a message can still be left). With `site.live_chat_hours` on and
  weekly hours set, outside office hours the chat is closed for new chats (an active chat can still get messages).
- **Statuses:** waiting (no staff reply yet), open (after the first staff reply), closed (by staff with a reason, by the
  visitor, or by the daily task after a day without messages as "no reply").
- **System lines** are stored as fixed keys (`suggest_whatsapp`, `suggest_call_back`, `closed_by_staff`,
  `closed_by_visitor`, `closed_idle`) and shown in the reader's language; suggestion lines carry a WhatsApp or
  Request a call back button (the call back only while `site.callbacks` is on).
- **Rate limits** (10 minutes): 1 new chat per visitor token and 5 per address hash; 20 messages per token and 60 per
  address hash (many phones share one address on mobile networks); 60 polls a minute per address hash.

## Privacy (DPDP)

The visitor is a random token in the `vsg_chat` cookie (HttpOnly, SameSite=Lax, Secure in production, 30 days, sent to
`/api/v1/chat` only); the table keeps its HMAC. Name and phone are optional; the phone field appears only after the
consent tick and is stored only with consent (E.164). `ipHash` only. Numbers are masked in the inbox; revealing needs
`candidates.view_contact` and is logged (`logDataAccess` subject `live_chat`). Alerts carry the chat code and page
only; audit metadata never has the text, name or number; no analytics events. Closed chats are deleted with their
messages after `live_chat.keep_days` (90 by default, 7 to 365).

## Audit actions

`live_chat.started`, `live_chat.replied` (`{ code, first }`), `live_chat.suggested` (`{ kind }`), `live_chat.closed`
(`{ reason }`), `live_chat.assigned`, `live_chat.availability_set`, `live_chat.phone_revealed`,
`live_chat.idle_closed` (`{ count }`), `live_chat.retention_deleted` (`{ count, keepDays }`).

## Translations to review

`src/i18n/messages/hi/worker-chat.json` and `te/worker-chat.json` were written without a native-speaker check.
