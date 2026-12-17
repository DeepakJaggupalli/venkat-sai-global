# Notice board (`src/modules/notices`, switch `notices.board`)

Staff post notices (office closed, new drive, deadline, general) with start and end times and an audience. The notice
board is the existing announcements feature (table `announcements`, service `src/modules/content/announcements.ts`,
pages `/admin/announcements`, schedule task `content.publish_scheduled`): this module adds a kind, Hindi and Telugu
wording typed by staff, the visitor's language on the public bar and homepage banners, and a "Notices" card on the
People Portal and Partner Portal homes. No new table, admin page or menu item.

## Data (`src/db/schema/content.ts`, migration 0024)

- `announcements.kind`: `general | office_closed | new_drive | deadline` (default `general`: every earlier
  announcement and every partner request).
- `announcements.translations`: `{ hi?: { title, body?, linkLabel? }, te?: { … } }` (CHECK: a JSON object). A language
  is stored only with its title; a missing field shows the English text. Plain text, rendered escaped.

## Switches and setting

| Key | What | Off |
|---|---|---|
| `notices.board` | Type and Hindi / Telugu fields on the staff announcement form, "Type" column in the list | The form and list as before; saving keeps the stored kind and wording |
| `site.notice_languages` (parents `site.announcements`, `notices.board`) | Public bar and homepage banners in Hindi or Telugu (`?lang=` on the homepage, else the saved public language) | English for everyone |
| `talent.notices` (parents `portal.talent`, `notices.board`) | "Notices" card on the People Portal home, in the worker's language | No card |
| `partner.notices` (parents `portal.recruiter`, `notices.board`) | "Notices" card on the Partner Portal home (English) | No card |
| `notices.portal_max` (setting, 1 to 10, default 3) | Notices on a portal card | |

A portal card lists published announcements for that portal (or "Everyone") placed as "Portal banner" or
"Notification centre", most important first. It renders nothing when there is none, and leaves out links to
switched-off pages.

## Files

| File | What |
|---|---|
| `labels.ts` | Kind labels, hints, icons and badge tones (client-safe) |
| `schemas.ts` | `noticeInputSchema` (the form's `notice:json` field), `toNoticeTranslations` (client-safe) |
| `localize.ts` | `noticeLocale`, `noticeWording` (each field + its language), `localizeNotice` (pure, client-safe) |
| `service.ts` | `noticeColumns(input)`: the kind / wording a staff save writes (only while `notices.board` is on) |
| `queries.ts` | `listPortalNotices(audience, locale)`, `localizePublicNotices(list, lang?)`, `noticeKindsFor(ids)` |
| `i18n.ts` | `noticesTranslator(locale)` for the `worker-notices` catalogue (en / hi / te, server-side) |

Components: `src/components/notices/` (`notice-kind-fields.tsx` form fieldset, `notice-kind-badge.tsx`,
`portal-notices-card.tsx`).

## Rules

- Permission: `announcements.manage` (unchanged). Portal cards are scoped by audience only; notices hold no personal data.
- People Portal notices are informational, never marketing (users under 18 use the portal).
- Partner requests stay `general` and English only: the staff form shows no notice fields for them and the partner
  schema has none.
- Hindi and Telugu notice text is typed by staff and labelled so in the form. The `worker-notices` labels in Hindi and
  Telugu were written by the developer and await native-speaker review.
