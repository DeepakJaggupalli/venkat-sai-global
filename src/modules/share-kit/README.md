# share-kit

Share kit for job sites without a posting API (switches `social.share_kit`, parent `site.requirements`, and
`social.share_kit_links`, parent `social.share_kit`). For each published requirement poster, staff get the poster in
square, story and landscape sizes and a ready text per site (Naukri, Naukrigulf, Indeed, Apna, WorkIndia, Shine,
foundit, LinkedIn, Facebook groups, WhatsApp status, groups and channel, plus the owner's own sites) with Copy and
Open site buttons. Every site gets its own link `/go/<site>/<slug>`, so visits and CVs per site are counted.

## Pages and routes
- `/admin/requirements/posters/<id>/share-kit` (content.view): the kit; `image?size=` downloads the picture (x2's
  `renderSocialImage`, nothing stored). Linked from Requirement posters ("Share kit", published posters only).
- `/admin/social/share-kit` (settings.view, edit settings.manage): sites on/off, name, posting page, text, picture
  size, order; custom sites; `share_kit.link_days` via the settings group card "Share kit".
- `/go/<site>/<slug>` (public, `social.share_kit_links`, path prefix in feature-paths): counts the visit, sets
  `vsg_via`, 307 to `/requirements/<slug>?utm_source=<site>&utm_medium=share_kit`.

## Public API
- `sites.ts` (client-safe): `BUILT_IN_SHARE_SITES`, `mergeShareSites(setting)`, `shareSitesToSetting(list)`,
  `renderShareText(template, values)`, `shareSiteOpenUrl(postUrl, text)`, `shareSiteKeyFromName`, `SHARE_IMAGE_SIZES`,
  `SHARE_KIT_SITES_PATH`.
- `cookie.ts` (client-safe): `VIA_COOKIE` (`vsg_via`), `viaCookie(siteKey, { days, production })`, `readViaCookie`.
- `service.ts` (server): `listShareSites`, `saveShareSites(ctx, input)` (audit `share_kit.sites_saved`),
  `getShareKitPoster(ctx, id)`, `buildShareKit(ctx, id)`, `resolveShareKitLink(site, slug)`,
  `recordShareKitVisit(link, visitor)`, `shareKitLinkDays()`, `shareSiteForCv(cookies)` (used by /send-cv/submit,
  which passes it to `submitCvSubmission` as `meta.shareSite`).
- `actions.ts`: `saveShareSitesAction` (`sites:json`).

## Rules
- Texts: placeholders {title} {country} {trades} {link} {no_fee_line} {registration_line}; the no-fee line
  (`social.no_fee_line`, default sentence when blank) and the link are always included; salaries exactly as written.
  Never candidate data.
- Counts are numbers only: `share_kit_visits` (poster, site, India day). One visit per visitor, poster and site per
  hour via `rateLimit` on the IP hash (never stored with the count); link previews (bots, WhatsApp) are not counted.
- CVs per site: `cv_submissions.share_site` for the poster's `requirement_entry_id`.
- Built-in keys are stored with counts: never rename one. Built-in sites can only be switched off.
