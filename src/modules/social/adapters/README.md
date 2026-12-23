# Post everywhere: channel adapters

Each adapter implements `SocialAdapter` (`../types.ts`): `verify(credentials)` for the Test connection button and
`send(job, credentials)` for one queued row. Adapters never read credentials themselves (the posting engine passes
them), never log tokens or raw responses, and turn every API error into a plain-English `error` for the Posted to log.
Nothing here is called during the build; the owner connects each account on Command Centre, Post everywhere, Social
accounts.

## Facebook Page and Instagram (meta.ts)

Switches `social.facebook`, `social.instagram`, `social.instagram_story` (checked by the posting engine before it
sends; the adapters do not read switches). Limits `social.facebook_daily_limit`, `social.instagram_daily_limit`.

- Owner setup (once):
  1. Be an admin of the Facebook Page. Switch the Instagram account to a professional (business or creator) account
     and link it to the Page (Instagram, Settings, Accounts Center, or the Page's linked accounts).
  2. At developers.facebook.com create a Meta app (type Business) and add the "Facebook Login for Business" and
     "Instagram" products.
  3. In the Graph API Explorer pick the app, ask for the permissions below, choose the Page and generate a user token;
     exchange it for a long-lived user token, then read `/me/accounts` to get the Page's long-lived access token and
     its Page ID. The Instagram account id is `/<page-id>?fields=instagram_business_account`.
  4. Save the Page ID and the Page token, then the Instagram account id, in Social accounts and press Test connection.
  5. Before the app is switched to Live mode only the app's own admins can post; Meta's app review is needed for the
     permissions when the app is Live.
- Permissions: `pages_manage_posts` (post on the Page), `pages_read_engagement` (read the Page name and posts),
  `instagram_basic` (read the Instagram account), `instagram_content_publish` (post to Instagram), and
  `pages_show_list` (to find the Page and its token in step 3).
- Graph API version: one constant `GRAPH_API` (v23.0). Every call has a 20 s timeout; POST bodies are form data with
  the token in the body; GET calls carry it in the query string. URLs and raw responses are never logged (only the
  error code, subcode and Meta's trace id).
- Facebook `send`: with a picture, `POST /{page-id}/photos` (`url` = the 4:5 JPEG from `prepareSocialImage`,
  `caption`); without one (or when the picture cannot be prepared), `POST /{page-id}/feed` (`message`, `link`). The log
  links to `https://www.facebook.com/<post id>`. `verify`: `GET /{page-id}?fields=name`.
- Instagram `send` (feed): needs a picture ("Instagram needs a picture. Add a poster or cover picture."). Checks
  `content_publishing_limit` first, creates a media container (`image_url` = the 4:5 JPEG, `caption`), polls its
  `status_code` (5 times, 3 s apart), then `media_publish`, then reads the `permalink` for the log. Story
  (`instagramStoryAdapter`): the same with `media_type=STORIES`, the 9:16 picture and no caption. Instagram posts with
  the Page token and the Instagram account id. `verify`: `GET /{ig-user-id}?fields=username`.
- Pictures (`../images.ts`): public JPG, PNG or WebP files only (never private files, PDFs or SVGs), auto-rotated,
  padded (never cropped) on the `social.image_background` colour to 1080x1350 (feed), 1080x1920 (story), 1080x1080
  (square) or 1200x628 (landscape), JPEG quality 85, under 8 MB, stored once per source, size and colour as a public
  `social_image` file and reused on retries.
- Errors: 190 (token expired or revoked) and 10 / 200-299 (missing permission, named) mark the account as broken;
  4, 9, 17, 32, 613, HTTP 429 and Instagram's publishing limit are tried again in an hour; Instagram picture errors
  (36000-36004, 9004, 2207xxx) fail with "Instagram could not use the picture (size or format)"; 5xx, transient
  errors, timeouts and network failures are tried again.

## Telegram and Google (telegram.ts, google-indexing.ts)

### Telegram channel (telegram.ts, switch `social.telegram`, limit `social.telegram_daily_limit`)

- Owner setup: in Telegram open @BotFather, send `/newbot`, copy the bot token. Open the channel, Administrators, add
  the bot as an admin with "Post messages". Save the token and the channel (`@name` for a public channel, or the
  numeric id `-100...` for a private one) in Social accounts, then press Test connection.
- `verify`: `getMe` (bot), `getChat` (channel title, shown as the account name), `getChatMember` (the bot must be an
  administrator with `can_post_messages`, else "Add the bot to the channel as an admin who can post").
- `send`: with a picture, `sendPhoto` (the 4:5 picture from `prepareSocialImage`, reused on retries) with the caption
  (max 1024 characters); without one, `sendMessage` with a link preview of the apply link. The link is added on its
  own line when the caption does not carry it yet. Public `@name` channels get a `https://t.me/<name>/<id>` link in
  the log; private channels have none.
- Errors: 429 tried again after Telegram's `retry_after`; 401 and "chat not found" / 403 mark the account as broken;
  5xx and timeouts (20 s) tried again; anything else fails with Telegram's description. The token is in the request
  path, so URLs and raw errors are never logged.

### Google job ping (google-indexing.ts and ../google-jobs.ts, switches `social.google_indexing`, `social.post_jobs`)

- Google allows the Indexing API only for JobPosting (and livestream) pages, so only job pages (`/jobs/<slug>`) and
  requirement pages are sent: `url_updated` when published, `url_deleted` when closed or archived. IndexNow (Bing,
  `seo.indexnow`) is unchanged; Google still reads the sitemap as before.
- Owner setup: verify the website in Google Search Console; in Google Cloud create a project, turn on the "Web Search
  Indexing API", create a service account and download its JSON key; in Search Console, Settings, Users and
  permissions, add the service account email as an Owner. Upload the JSON key in Social accounts, then Test
  connection (it only fetches an access token; nothing is sent to Google).
- Sign-in: a JWT (RS256, `node:crypto`) for the `indexing` scope is exchanged at Google's token endpoint; the access
  token is kept in memory until a minute before it expires. Only URLs on our own site are ever sent.
- Errors: 429 (daily quota, `social.google_daily_limit` keeps us under it) and 5xx / timeouts are tried again; 403
  marks the account as broken ("add the service account as an Owner of the site in Search Console", or "turn on the
  Web Search Indexing API"); 400 fails with Google's message.
- Employer jobs: `queueGoogleJobNotice` is called by `jobs/publication.ts` (live publication) and
  `jobs/lifecycle-service.ts` (close). It never throws, so a job is never blocked by Google.

## Google Business Profile and LinkedIn Page (google-business.ts, linkedin.ts; Wave 16)

Optional channels: switches `social.google_business`, `social.linkedin` (parent `social.posting`; while off the
channel is not offered in ticks, cards, filters or setup help), limits `social.google_business_daily_limit` (10),
`social.linkedin_daily_limit` (20). Never part of the defaults (`social.default_channels`): staff tick them per item.
Both show "Needs a one-time approval and login" until the owner connects them; nothing is queued as sendable and
nothing is posted without a connected account.

- Connection (`../oauth-connect.ts`, `../oauth.ts`, routes `/admin/social/accounts/oauth/<account>` and `.../callback`,
  chooser `/admin/social/accounts/choose/<account>`): the owner saves the app's client ID and client secret, presses
  "Log in with Google/LinkedIn" (random state in an encrypted httpOnly SameSite=Lax cookie bound to the staff member,
  10 minutes), approves at the provider, and the callback swaps the code for tokens and lists the locations / Pages
  the login manages (one = connected at once; several = chooser; none or refused = the login is withdrawn). Stored
  encrypted in `social.google_business_credentials` / `social.linkedin_credentials`: client id and secret, access and
  refresh tokens with expiry, the chosen target and its name. Never a password. Audit: `social.account_app_saved`,
  `social.account_connected` (account only). Disconnect revokes the login at the provider, then clears the setting.
- Tokens: refreshed 5 minutes before expiry or after a 401 (once), saved back encrypted only while the same app and
  target are still saved (`saveRefreshedSocialTokens`). No refresh token (or an expired one) = "Log in again on Social
  accounts" and the account shows a problem.
- Google `send`: `POST https://mybusiness.googleapis.com/v4/accounts/{accountId}/locations/{locationId}/localPosts`
  with `languageCode` "en", `topicType` STANDARD, `summary` (caption within 1500), `callToAction` LEARN_MORE with the
  tracked link, and `media` (the 1200x628 picture from `prepareSocialImage`) when the item has one. externalId = the
  post `name`, externalUrl = `searchUrl`. `verify`: location title from the Business Information API. Listing: Account
  Management API (accounts) + Business Information API (locations, `readMask=name,title`).
- LinkedIn `send`: `POST https://api.linkedin.com/rest/posts` with `LinkedIn-Version` (`LINKEDIN_API_VERSION` in
  `../oauth.ts`, YYYYMM: move it forward yearly) and `X-Restli-Protocol-Version: 2.0.0`; author = the Page URN,
  commentary (caption within 3000, LinkedIn "little text": reserved characters escaped, #words as hashtags), PUBLIC,
  MAIN_FEED, an article card (`source` = the tracked link, `title`), PUBLISHED. externalId = the `x-restli-id` header,
  externalUrl = `https://www.linkedin.com/feed/update/<urn>/`. No picture is uploaded (the card has no thumbnail).
  `verify`: the Page name (`/rest/organizations/{id}`). Listing: `organizationAcls?q=roleAssignee` (ADMINISTRATOR or
  CONTENT_ADMINISTRATOR, APPROVED).
- Errors: 401 refresh once, then "Log in again on Social accounts" (account problem); 403 "The app is not approved for
  this, or the login does not manage this Page/Profile" (account problem); 429, 5xx and timeouts (20 s) tried again;
  anything else fails with the provider's short message. Tokens are only in the Authorization header and never logged.
