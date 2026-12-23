# Post everywhere (`src/modules/social`)

Switches (Settings, Modules, "Post everywhere"): `social.posting` (parent of everything below), `social.facebook`,
`social.instagram`, `social.instagram_story` (parent `social.instagram`), `social.telegram`, `social.google_indexing`,
`social.failure_alerts`, and the optional Wave 16 channels `social.google_business` (Google Business Profile) and
`social.linkedin` (LinkedIn Page). Table: `social_posts` (schema `src/db/schema/social-posts.ts`, migration 0021; the
two channel values are text-enum constants, no migration).

When an item is published, the publish hooks (x4) and the job hooks (x3) call `queueSocialPost` once per channel. The
`social.send_queued` task (and an `after()` kick right after queueing) sends each row through the channel adapter.
Staff see every row in the **Posted to** log (`/admin/social`, `content.view`); the owner connects the accounts on
**Social accounts** (`/admin/social/accounts`, `settings.view`; changes `settings.integrations`).

## Public API

| File | Exports |
|---|---|
| `rules.ts` (client-safe) | `SOCIAL_ACCOUNTS`, `SOCIAL_OAUTH_ACCOUNTS`, `isSocialOAuthAccount`, `SOCIAL_OAUTH_PROVIDER`, `SOCIAL_OAUTH_NOT_CONNECTED`, `SOCIAL_OAUTH_RESULTS`, `socialOAuthStartPath` / `socialOAuthCallbackPath` / `socialOAuthChoosePath`, `SOCIAL_TEST_POST_CHANNELS`, labels (`SOCIAL_ACCOUNT_LABELS`, `SOCIAL_CHANNEL_LABELS`, `SOCIAL_STATUS_LABELS`, `SOCIAL_STATUS_TONES`, `SOCIAL_SOURCE_LABELS`), `SOCIAL_CHANNEL_SWITCH`, `SOCIAL_ACCOUNT_SWITCH`, `accountOf`, `channelsOfAccount`, `SOCIAL_LIMIT_SETTING`, `SOCIAL_CREDENTIALS_SETTING`, `SOCIAL_PATHS`, `socialLogHref(filters)`, `socialItemAdminHref`, `trackedSocialUrl` |
| `schemas.ts` (client-safe) | `socialConnectSchema` (per account), `socialAccountSchema`, `socialOAuthAppSchema`, `socialOAuthChooseSchema`, `socialOAuthNoticeSchema`, `socialTestPostSchema`, `socialPostIdSchema`, `parseSocialLogSearch` |
| `types.ts` | Shared types of every Post everywhere item (`SocialSource`, `SocialSourceDetails`, credentials, `SocialSendJob`, `SocialSendResult`, `SocialAdapter`) |
| `queue.ts` | `queueSocialPost(input, tx?)` (never throws; null when switched off), `socialChannelOn`, `kickSocialSender`, `retrySocialPost`, `cancelSocialPost` |
| `credentials.ts` | `loadSocialCredentials`, `accountConnected`, `saveSocialCredentials`, `clearSocialCredentials`, `loadSocialOAuthStored`, `saveSocialOAuthStored`, `saveRefreshedSocialTokens` (server only; values never leave the server) |
| `accounts.ts` | `getSocialAccountsOverview`, `connectSocialAccount`, `testSocialAccount`, `disconnectSocialAccount` (OAuth accounts: also revoked), `setSocialAccountStatus`, `verifyAndRecordSocialAccount` |
| `oauth.ts` | Provider OAuth of Google Business Profile and LinkedIn: `socialOAuthRedirectUri`, `socialOAuthAuthorizeUrl`, `exchangeSocialOAuthCode`, `revokeSocialOAuthTokens`, `freshAccessToken`, `callWithSocialToken`, `socialApiFetch`, `listGoogleBusinessLocations`, `listLinkedInOrganizations`, `LINKEDIN_API_VERSION` |
| `oauth-connect.ts` | `saveSocialOAuthApp`, `startSocialOAuth`, `finishSocialOAuth`, `socialOAuthChoices`, `chooseSocialOAuthTarget`, `socialOAuthAccountOn`, the state cookie constants |
| `sender.ts` | `sendDueSocialPosts({ onlyIds? })` |
| `test-post.ts` | `queueTestPost`, `testPostPictureFileId`, `testPostCaption` |
| `queries.ts` | `listSocialPosts`, `countSocialPostsByStatus`, `socialUsageLast24h`, `latestTestPosts` |
| `actions.ts` | connect, test connection, disconnect, test post, retry, cancel, save the OAuth app, choose the location / Page |
| `tasks.ts` | `social.send_queued` (5 min, `social.posting`), `social.cleanup` (daily, always runs) |
| `adapters/index.ts` | `SOCIAL_ADAPTERS` (channel → adapter; x2 Meta, x3 Telegram and Google, Wave 16 Google Business Profile and LinkedIn: see `adapters/README.md`) |

Other items' files: `captions.ts`, `images.ts` (x2), `sources.ts` (x4), `adapters/meta.ts` (x2),
`adapters/telegram.ts`, `adapters/google-indexing.ts` (x3).

## Rules

- **One post per item per channel** (partial unique index). Publishing again never posts twice; staff press Retry on
  the same row. Google notices may repeat; one still waiting for the same page and action covers a new one.
- **Never blocks publishing.** `queueSocialPost` inserts in a savepoint of the caller's transaction and only logs a
  warning when anything goes wrong.
- **Off and not connected.** `social.posting` or the channel switch off: nothing is queued (null). Channel on but not
  connected: the row is logged as Skipped with "<account> is not connected". Both are checked again at send time.
  While `social.posting` is off, waiting rows stay in the queue.
- **Instagram** posts with the Facebook Page token, so it counts as connected only with Facebook. Feed posts and
  stories share the rolling 24-hour limit (`social.instagram_daily_limit`, Instagram allows 50). A row over its
  account's limit waits until the oldest post of the window is 24 hours old.
- **Tries.** A retryable error puts the row back in the queue for `social.retry_minutes` (or longer when the channel
  says so) with the reason "Try N of M failed: ..."; after `social.max_attempts` tries, or a non-retryable error, it is
  Failed and staff with `content.publish` get `social.post_failed` once (switch `social.failure_alerts`; test posts do
  not alert). A row left in Sending for 15 minutes (a crash) is marked Failed, not sent again: it may already be live.
- **Links** carry `utm_source=<channel>&utm_medium=social&utm_campaign=<content type>`; Google gets the canonical URL.
- **Privacy.** Never candidate data. Tokens and keys are encrypted settings (group "Social account secrets", refused by
  the generic settings form) and are never logged, audited, put in error text or sent to the browser.
- **Audit:** `social.account_connected`, `social.account_disconnected`, `social.account_tested` (channel, ok),
  `social.post_retried`, `social.post_cancelled`.
- **Cleanup.** Rows older than `social.keep_days` (not waiting or sending) are deleted daily with their prepared
  pictures. The posts on Facebook, Instagram and Telegram stay.
