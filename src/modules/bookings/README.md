# Bookings (`src/modules/bookings`)

Online booking of trade tests (for example a 6G pipe welding test) and training seats at the Venkat Sai centre,
with a fixed number of seats per date. Individuals book one seat; travel agencies and companies book 1–20 seats.

Tables (`src/db/schema/bookings.ts`): `booking_slots` (code `VSG-SLT-…`) and `slot_bookings` (code `VSG-BKG-…`).
`booking_slots.bookedSeats` = seats of the slot's bookings that are not cancelled, always `<= capacity`.

## Rules

- **Seats are taken atomically** inside the booking transaction:
  `UPDATE booking_slots SET booked_seats = booked_seats + n WHERE id = … AND status = 'open' AND booked_seats + n <= capacity AND <starts later> RETURNING …`.
  The second of two people racing for the last seat gets `ActionError` code `slot_full`.
- **One active booking per phone per slot** (partial unique index `slot_bookings_active_phone_uq`): the public form
  returns the existing booking (`existing: true`), also when a double tap races for the last seat. Its code, seats
  and company go back only when the same name is typed (`sameName`); otherwise `code: null` and the page says the
  number is already booked (someone who only knows a number never sees another person's booking). Staff get an
  error naming it.
- **Lock order:** slot row first, then its bookings (`setBookingStatus`, `cancelSlot`, staff bookings), so
  concurrent changes on one date wait for each other instead of deadlocking.
- Cancelling a booking gives its seats back; restoring it takes them again only while seats are free.
- Bookings close when the slot starts (venue time, Asia/Kolkata). Closed slots take no new public bookings; staff can
  still add bookings until the day. Cancelling a slot is final: its `booked` bookings become `cancelled` with
  `cancelledWithSlot = true` (the people to tell).
- Fees are free text typed by staff (`feeNote`), shown as written; the system never states amounts.
- Public form: zod-validated, consent required, honeypot, rate limits (10 per 10 minutes and 30 per day per network,
  5 per hour per phone), `ipHash` only. One network holds at most `WEBSITE_SEATS_PER_NETWORK` (20) website seats per
  date across all the numbers typed from it (no seat hoarding with made-up numbers); staff bookings are not capped.

## Public API

| File | Exports |
|---|---|
| `schemas.ts` (client-safe) | `BOOKINGS_PERMISSION` (`recruitment.assessments`), paths, labels/tones, `bookingRequestSchema`, `staffBookingSchema`, `bookingSlotSchema`, `slotCancelSchema`, `bookingStatusSchema`, `publicSlotFiltersSchema`, `staffSlotFiltersSchema`, `PublicSlotView`, `BookingResult` |
| `rules.ts` (client-safe, pure) | `venueNow`, `isSlotUpcoming`, `seatsLeft`, `seatsLeftLabel`, `formatSlotDate`, `formatClock`, `formatTimeRange`, `groupByDate`, WhatsApp message builders, `whatsappShareHref`, `buildIcs` |
| `queries.ts` | `listPublicSlots`, `getPublicSlot`, `findPublicCourse`, `countBookableSlotsForCourse`, `listSlotsForStaff`, `upcomingSlotSummary`, `getSlotForStaff` (phones need `candidates.view_contact`, views logged), `listBookingPackLinks` (candidate pack: profiles and CV submissions that may stand behind each booking), `listCourseOptions` |
| `pack.ts` (pure, no database) | `CANDIDATE_PACK_PERMISSIONS`, `PACK_MAX_PEOPLE`, `packSource`, `buildPackRows`, `packCoverModel`, `addPackCover`, `renderPackSummary`, `packFilename` (candidate pack PDF for one date, switch `ops.interview_packs`) |
| `service.ts` | `bookSlot` (public), `createStaffBooking`, `setBookingStatus`, `createSlot`, `updateSlot`, `setSlotOpen`, `cancelSlot` |
| `actions.ts` | `bookSlotAction`, `saveSlotAction`, `setSlotOpenAction`, `cancelSlotAction`, `setBookingStatusAction`, `addStaffBookingAction` |

Notifications: `booking.received` (staff in-app without the phone number; business inbox email with it).

Routes: `/book`, `/book/<slot code>`, `/book/<slot code>/calendar` (.ics), `/admin/bookings`, `/admin/bookings/new`,
`/admin/bookings/<id>`, `/admin/bookings/<id>/edit`, `/admin/bookings/<id>/print`, `/admin/bookings/<id>/export`,
`/admin/bookings/<id>/pack` (candidate pack PDF), `/admin/bookings/<id>/badges` (day badges PDF),
`/admin/bookings/checkin/badge/<token>` (badge QR redirect).

Tests: `rules.test.ts` (pure logic and schemas), `pack.test.ts` (candidate pack rows and cover), `bookings.integration.test.ts` (race for the last seat, duplicate
phone, cancel frees seats, closed / past / cancelled slots, notifications, masking) against a `vsg_t_*` database.

## Day badges (`ops.day_badges`)

`GET /admin/bookings/<id>/badges` prints an A4 sheet of 8 badges (90 x 65 mm, crop marks) for everyone on a date who
is not cancelled; `?booking=<booking id>` prints one badge on A6. A badge holds the name as booked, a photo or
initials, trade, booking code (and the token number when the token queue gave one), date and venue time, place and a
QR code. Guard: staff sign-in + `recruitment.assessments`, the staff 2FA rule, the switch, 30 downloads an hour per
staff member (`admin:slot-badges:<user>`). Photos need `candidates.view` too and come only from a People Portal
profile under the booking's own name (never a group booking, never someone under 18), through the files module's
access rules. Every download is logged (`data_access_logs`: `booking_slot`, category `day_badges`, access type
`download`, the table has no `print` type), plus one row per printed photo against the candidate.

The QR is `bookingBadgeUrl(code, slotDate)`: a signed `booking-badge` token holding the booking code only, valid
until two days after the date. `/admin/bookings/checkin/badge/<token>` verifies it and redirects to the existing
check-in page (which needs staff sign-in and the bookings permission); forged or expired tokens get a 404.

Names the standard PDF font cannot draw (Telugu, Hindi and other scripts) get a blank line to write by hand; initials
use Latin letters only, with no transliteration.

| File | Exports |
|---|---|
| `badges.ts` (pure) | `BADGES_MAX_PEOPLE`, `badgeInitials`, `badgePhotoCandidateId`, `badgeWhen`, `buildBadgeCards`, `badgeFilename`, sheet geometry (`sheetCardOrigins`, `singleCardOrigin`, `cropMarks`, `sheetsOf`) |
| `pass.ts` | adds `bookingBadgeUrl`, `bookingCodeFromBadge`, `bookingSlotCode` |
| `src/server/pdf/badges.ts` | `loadBadgePhotos`, `renderBadgesPdf` |

## Calendar files in Hindi and Telugu (`site.booking_calendar`)

`/book/<slot code>/calendar?ref=<booking code>&lang=en|hi|te`: with the switch on the title, description and link
follow `lang` (catalogue `worker-calendar`, words built by `calendar-i18n.ts`): kind and title, trade, booking code,
the venue clock time with "India time (IST)", place, what to bring, the fee note as typed, "never pay anyone for a
job", the office number and a link to `/prepare` (when `site.prep_guide` is on; training dates link to the slot's
page). `DTSTART` / `DTEND` stay in UTC so every calendar app shows the right local time. With the switch off the
route ignores `lang` and serves the original English file. `buildIcs` gained an optional `url`;
`bookingCalendarPath(slotCode, bookingCode, lang)` (rules.ts) builds the link. Links: the booking confirmation (saved
language), the entry pass page (switch on) and the People Portal home (rendered by the talent pages).

### Docs to add

- Staff guide, bookings: "Print day badges (PDF)" on a booking date, the one-person "Badge" link, cutting along the
  crop marks, photos only from the person's own profile, hand-written names for Telugu or Hindi script, scanning the
  QR at the desk, prints logged.
- Worker guide: "Add to calendar" on the confirmation, the entry pass and the People Portal home saves the date in the
  phone calendar in English, Hindi or Telugu.
- Modules list: `ops.day_badges` (Recruitment) and `site.booking_calendar` (Website).
- Hindi and Telugu strings of `worker-calendar` need native-speaker review.
