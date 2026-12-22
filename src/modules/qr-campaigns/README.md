# qr-campaigns

QR campaign tracker (switch `ops.qr_campaigns`; children `ops.qr_campaigns_links`, `ops.qr_campaigns_results`,
`ops.qr_campaigns_poster`). Staff make one campaign per offline place we advertise (village poster, newspaper ad, ITI
or college visit, pamphlet, wall painting, bus stand, walk-in drive, radio, WhatsApp group). Each has a short link
`/q/<code>` and a QR code of it (`/q/<code>?s=qr`). The tracker shows visits (QR vs typed link), CVs, bookings and
call-backs per campaign, and the cost per CV in the campaign's own currency.

## Pages and routes
- `/admin/campaigns` (content.view; New campaign with content.edit): list with counts, status and kind filters, and
  the settings card "QR campaigns" (`qr_campaigns.cookie_days`, `qr_campaigns.poster_line`; edit with settings.manage).
- `/admin/campaigns/new` (content.edit).
- `/admin/campaigns/<id>` (content.view): QR preview, PNG / SVG download, copy link, visits per day (60 India days),
  results (reference codes link to the CV, booking slot or call-back only for staff with that page's permission),
  pause / end / restart and the edit form (content.edit).
- `/admin/campaigns/<id>/qr?format=png|svg` (content.view): the QR download.
- `/admin/campaigns/<id>/poster` (content.view, `ops.qr_campaigns_poster`): A4 poster + sheet of 12 stickers.
- `/q/<code>` (public, `ops.qr_campaigns_links`; path prefix `/q/` in feature-paths): counts a visit for an active
  campaign, sets `vsg_cmp` (only while `ops.qr_campaigns_results` is on) and 307s to the landing page with
  `utm_source=qr_campaign&utm_medium=<qr|link>&utm_campaign=<code>`. Paused / ended: the landing page, nothing counted,
  no cookie. Unknown code: `/`. Landing page switched off (`featureForPath`): `/`. Off: 404.

## Public API
- `labels.ts` (client-safe): switch and permission constants, `QR_CAMPAIGNS_PATH`, `campaignAdminPath(id)`,
  `campaignShortPath(code)`, `campaignQrPath(code)`, kind, status and result labels, kind and status options.
- `cookie.ts` (client-safe): `CAMPAIGN_COOKIE` (`vsg_cmp`), `campaignCookie(code, { days, production })`,
  `readCampaignCookie(value)`.
- `landing.ts` (pure; imports `isProtectedPath` from `src/proxy.ts`, so server use only): `safeLandingPath(input)`,
  `campaignLandingUrl(path, code, channel)`.
- `schemas.ts`: `campaignFormSchema`, `campaignStatusSchema`, `campaignListSearchSchema`, `qrFormatSchema`,
  `isCampaignId`.
- `service.ts` (server): `createCampaign`, `updateCampaign`, `setCampaignStatus` (audit `qr_campaign.created`,
  `qr_campaign.updated`, `qr_campaign.status_changed`), `resolveCampaignLink(code)`, `campaignLandingPath(link,
  channel)`, `recordCampaignVisit(link, channel, visitor)`, `campaignCookieDays()`, `recordCampaignResult(kind, code,
  campaignCode)`, `recordCampaignResultFromCookies(kind, code, store?)`, `campaignCodeLocked(tx, id)`.
- `queries.ts` (server, content.view): `listCampaigns(ctx, search, page)`, `getCampaign(ctx, id)`,
  `getCampaignDetail(ctx, id)`.
- `qr.ts` (server): `campaignLinkUrl`, `campaignQrUrl`, `campaignQrSvg`, `campaignQrPng`, `campaignQrDataUrl`.
- `actions.ts`: `saveCampaignAction` (form; `id` = edit), `setCampaignStatusAction({ id, status })`.

## Where results are counted
`recordCampaignResultFromCookies` is called after `submitCvSubmission` (`/send-cv/submit`, with `request.cookies`),
after `bookSlot` in `bookSlotAction` (new bookings only) and after `submitCallbackRequest` in
`requestCallbackAction`. It never throws (logs), and does nothing while `ops.qr_campaigns_results` is off, for a
dropped request (code null), without a valid cookie or when the campaign is not active. One row per record
(`onConflictDoNothing` on the partial unique indexes).

## Rules
- Privacy: visits are numbers per India day and channel; one per visitor per campaign per hour via
  `rateLimit(qr:<campaignId>:<ipHash>)` (the hash is never stored with the count); link previews are not counted.
  `vsg_cmp` holds the campaign code only. Results point to the record and name no one; erased records stay counted.
- Codes are never reused (campaigns are never deleted) and cannot change once a visit or result was counted.
- Money: the cost keeps its own currency; cost per CV only within that currency; never summed across currencies.
- Poster: the poster line (blank = "Scan to see jobs abroad") and the no-fee line (`social.no_fee_line`); no salaries
  or promises.
