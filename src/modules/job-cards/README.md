# job-cards

Social media job cards (switch `social.job_cards`, parent `site.requirements`; `social.job_cards_story` and
`social.job_cards_qr`, parent `social.job_cards`). A designed picture of a published requirement poster, made from its
data, in square (1080 x 1080) and story (1080 x 1920) sizes, with a QR code. For posters whose photo is hard to read or
missing; the share kit (`src/modules/share-kit`) still pads the poster photo itself.

## Pages and routes
- `/admin/requirements/posters/<id>/cards` (content.view): previews, Download and Share (Web Share API with the PNG
  where the device can share files), the "QR opens" choice (GET form `?qr=<site>`), a warning for text outside Latin
  script. Linked from Requirement posters ("Job cards", published posters) and the share kit page header.
- `.../cards/image?size=square|story&qr=<site>&download=1` (content.view): the PNG from `next/og`. Nothing stored,
  `Cache-Control: private, no-store`. Story while `social.job_cards_story` is off: 404.

## Public API
- `layout.ts` (client-safe): `JOB_CARD_SIZES`, `jobCardsPagePath`, `jobCardImagePath`, `jobCardFileName`,
  `hasNonLatinText`, text fitting rules.
- `schemas.ts` (client-safe): `jobCardPosterIdSchema`, `jobCardSizeSchema`, `jobCardImageQuerySchema`.
- `service.ts` (server): `getJobCardData(ctx, posterId, { qr })`, `listJobCardQrChoices()`.
- `render.tsx` (server): `renderJobCard(data, size, { download })`.

## Rules
- Sources, never copies: `getShareKitPoster` (live posters only), the Post everywhere item details for trades with pay
  exactly as written (never converted, added or invented), the apply-by date of the published version only (left off
  once passed), `social.no_fee_line` (always on the card; blank = default sentence), `social.registration_line` (when
  set), the share kit's `/go/<site>/<slug>` links for the QR while `social.share_kit_links` is on.
- Settings (group "Job cards"): `job_cards.max_trades` (1..12; more = "and more on our website"),
  `job_cards.footer_line` (blank = the site address).
- The card is English and its font is Latin only; no candidate data, no "guaranteed" or "visa free" wording.
