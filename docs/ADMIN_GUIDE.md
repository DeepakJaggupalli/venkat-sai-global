# Venkat Sai Global — Command Centre guide

How the Venkat Sai team does the daily work in the Command Centre (`/admin`). Organised by task. Every route
is relative to the website address (for example `https://<domain>/admin/cv-submissions`). What you can see
depends on your role (§15); if a page or button is missing, you do not have the permission for it.

Sign in at `/sign-in`. Staff must set up two-factor authentication at `/account/security` before the Command
Centre opens fully. The left-hand menu follows the sections of this guide; the bell shows notifications
(`/account/notifications`). The dashboard at `/admin` shows today's numbers; `/admin/tasks` lists your work items
and reminders; `/admin/messages` holds conversations with employers, partners and institutions.

## 1. Requirement posters (the phone job)

Posters such as "Urgent requirement for Dubai — Mechanical helper — 900 AED" go on the website straight from a
phone. Full details, including the one-time phone setup, are in `REQUIREMENT_POSTERS.md`.

- **Android:** install the website as an app once (Chrome ⋮ → Install app). Then in Gallery or WhatsApp open
  the poster → Share → **Venkat Sai Global**. The "Post requirement" page opens with the image attached; pick the
  country, type the trades (one per line, salary after a dash: `Mechanical helper - 900 AED`), tap **Publish now**.
- **iPhone, or any computer:** `/admin/requirements/posters/new` → Choose photo → Publish now.
- **Everyone else can share too** (same app, same Share button): candidates and employers who share a photo or
  document land on `/share/choose` and pick **Send as my CV** or **Post a job requirement (I'm hiring)**.
- **Requirements posted by the public** (`/requirements/submit`) never go live on their own: each one is a draft
  poster in the approval centre marked "Submitted by the public - check before publishing", with the contact
  details in an employer enquiry (Leads → Enquiries; the enquiry links to the draft). Call the employer, fix the
  draft in the content editor if needed (title, trades, company name), then **approve** it in `/admin/approvals`:
  approval makes the poster image public and publishes the entry. Reject it if it is not genuine.
- **Manage:** `/admin/requirements/posters` — Archive (closed, off the website), Unarchive, Delete (to the bin),
  Edit (opens the full editor at `/admin/content/requirement_posts/<id>` for company name, benefits, apply-by date).
- Needs the Content Manager role (or `content.edit` + `media.manage`). Without `content.publish` the poster goes to
  the approval centre first.
- **Posters that show people's faces** must go through the media library (§9) so consent is recorded.

Published posters appear on the homepage, at `/requirements` and `/requirements/<slug>`, with WhatsApp, Call and
"Apply: send your CV" buttons.
The six newest come first on the homepage, right below the opening headline, for every visitor (the main button there
reads "Apply for open jobs" while any requirement is published). Every card has two big buttons: **Apply** (the CV
form with that requirement already picked) and **WhatsApp** (a message to the office naming the job, with its link).
A poster without a public image still shows, as a text card. The apply-by date is not shown on the website.
The card beside the headline is always the route from Vizag with the small plane; a hero image or video set on the
Homepage entry is not shown there.

## 2. CV submissions (`/admin/cv-submissions`)

Every CV sent through `/send-cv` lands here, newest first, and a copy goes to the business inbox email (CVs shared
from a phone's Share button arrive the same way, with the shared file as the CV). The
list shows name, phone (with **Call** and **WhatsApp** buttons — using them is logged), trade, country, the
requirement it was for, date and status. Filter by status, trade, country or search by name.

1. **Call or WhatsApp the candidate.** The WhatsApp button opens a prefilled message.
2. **Set the status** on the list (quick update) or the detail page: **New → Contacted → Shortlisted** or **Not
   suitable**.
3. **Open the detail page** `/admin/cv-submissions/<id>`: all fields, the candidate's notes, the CV download, and
   **Remarks (staff only)** — never shown to the candidate, every change audited. Write what matters: "Called
   Monday, has passport, good TIG welder".
4. **Passport number:** only the last four digits show. **Show full number (logged)** reveals it and records who
   looked and when (needs `candidates.view_documents`). Reveal only when you are preparing the candidate's file.
5. **Documents** (same page): certificates, licences, passport cover / first page / last page, photo on white
   background, other. Add them yourself (one file at a time, max 4 MB) or **Copy upload link** and send it to the
   candidate on WhatsApp — the link is valid for 7 days, lets the candidate add files only and shows nothing that
   is stored. Passport pages and the photo replace the previous file of that kind. From **Selected** to **Ticket**
   a **Travel file** card shows which visa-file documents are received and which are still needed (switch
   `ops.travel_documents`); the worker sees the same list under **Travel documents** in the People Portal once their
   phone number is verified, and can add the missing ones there.
6. **CV pack / Visa pack:** `Download CV pack` and `Download visa pack` build one PDF in the standard order
   (resume, certificates, licences, other, passport pages, photo). If the CV is a Word file it cannot be merged;
   download it separately and send it alongside. Both downloads are logged.
7. **Excel:** the **Download Excel** button on the list (`/admin/cv-submissions/export`) exports the filtered
   list. Full phone numbers appear only with `candidates.view_contact`, full passport numbers only with
   `candidates.view_documents`; otherwise they are masked (`XXXX1234`). Every export is logged with the filters used.

Rate limits protect the public form (5 per 10 minutes per IP, 3 per hour per phone), so a candidate who sends
twice quickly may be blocked for a while — that is expected.

### Applicants and Excel

People apply from a poster (**Apply now**, `/send-cv?requirement=<slug>`) in under a minute: only name, mobile
number and trade are required. Email, experience abroad and in India, passport number and expiry, preferred country,
notes and a CV (photo or PDF) are optional, so a worker without a CV can apply now and send it later on WhatsApp.

- **Per poster:** every poster on `/admin/requirements/posters` has an **Applicants (N)** button. It opens
  `/admin/requirements/posters/<id>/applicants`: S.No, Name, Trade, Passport No, Exp abroad, Exp India, Email,
  Phone (with **Call** and **WhatsApp**), Applied on and Status, newest first. Search by name, phone or the last 4
  of the passport number; filter by status. **Copy all phone numbers** copies every number of the list (one per
  line) for a WhatsApp broadcast; the copy is logged. If the phone's browser (for example on an iPhone) does not
  copy straight away, the numbers open in a sheet: tap **Copy numbers** once more. **Matching CVs** is still next
  to it.
- **Everyone:** `/admin/cv-submissions` has the same columns plus **Applied for**, and filters for the requirement,
  source (website or Excel import), **Has CV / No CV yet**, trade, country and passport expiry. On a phone each
  person is a card with big Call and WhatsApp buttons.
- **No CV yet:** the row says so. Tap **Ask for CV** (a WhatsApp message with the reference). When the CV arrives,
  save it from WhatsApp and use **Attach CV** on the detail page. Until then the CV pack has a "No CV file" page.
- **Download Excel** (both pages; the poster page adds `?requirement=<id>`): S.No, Name, Trade, Passport No, Exp
  Abroad (yrs), Exp India (yrs), Email, Phone, Applied for, Applied on, Status, Preferred country, Passport expiry,
  Candidate notes, Staff remarks, then Total exp (yrs) (the only figure for people who applied before experience
  was split) and the Reference, with the company name on the first row. Full phone numbers and emails need
  `candidates.view_contact`; full passport numbers need `candidates.view_documents` (otherwise `XXXX1234`), on
  screen and in Excel. Every download is logged.
- **Detail page extras:** "Referred with code …" when the person came from a refer-a-friend link; **Create invoice
  for this worker** from Selected onwards (needs `commercial.invoices`); **Ask for a review** once Departed.

### Import CVs from Excel (`/admin/cv-submissions/import`)

For the CVs the office already keeps in Excel. Needs `candidates.manage`. Imported people appear in the CV list
(filter **Excel import**), in CV matching and in the passport expiry reminders. Nobody gets a message.

1. **Download template.** One person per row. Name, Phone and Trade are needed; Passport No, Passport Expiry
   (day-month-year), Exp Abroad, Exp India, Email, Preferred Country and Remarks are optional. Pick the trade and
   country from the dropdowns so matching works (other trades are kept as typed). Instructions are on the second
   sheet. A CV list downloaded from this site, or your own sheet with Name / Phone / Trade columns, also works.
2. **Choose the file** (.xlsx, up to 4 MB and 2,000 people) and tap **Check file**. Nothing is saved yet. Only one
   sheet is read: if the file has more sheets with people, the check says so (put everyone on one sheet, or import
   each sheet as its own file).
3. **Check the result:** *Ready to add*, *Need fixing* (missing or wrong name, phone, trade, passport number or
   date — with the Excel row number), *Already in the CV list* (same phone, or same passport number when you have
   `candidates.view_documents`) and *Repeated in this file*. Only the ready rows are added. Tick **These people
   gave us their CV and agreed that we contact them about jobs** — only import people who did — then tap **Import**.
4. The summary links to the imported CVs. Fix the skipped rows in Excel and upload the same file again: people
   already added are skipped, so nobody is added twice.

The file is read in memory and never stored. Imported rows have no CV file (ask for it on WhatsApp), start at
**CV received**, and the import is recorded in the audit log (counts only).

## 3. Resume requests (`/admin/resume-requests`)

"Prepare my resume" (`/resume-service`) is the one **paid** candidate service. It is never a condition for a
job and never a placement fee. Statuses: Submitted → **Awaiting payment** → **Paid** / **Fee waived** → **Resume
ready** → **Delivered**, or Cancelled.

1. **Set the price once:** the Price card at the bottom (needs `settings.manage`). Amount + currency; `0` shows
   "Price on request" on the website and staff quote it on WhatsApp.
2. New requests arrive as **Awaiting payment**. Open `/admin/resume-requests/<id>`; the **WhatsApp** button
   prefills a message with the request code. Collect the fee (UPI, bank transfer, cash at the centre).
3. **Record payment** (with an optional reference such as the UPI id) or **Waive the fee and generate**. Either
   one generates the Word and PDF resume in the Venkat Sai layout at once.
4. Check the details; **edit** them if the candidate made a mistake, then **Generate again**.
5. **Copy download link** and send it on WhatsApp. The private link works for 30 days; the candidate's first
   download marks the request **Delivered**. Cancelling the request switches every link off.
6. **Blank templates** for walk-in candidates: `/admin/resume-requests/template?format=docx` or `?format=pdf`
   (buttons at the top of the list).
7. **Excel** of all requests: `/admin/resume-requests/export` (same masking rules as CVs).

Every view of a request and every download is logged; payments, generation and links are audited. Online
payment is off until Razorpay is set up (see `OPERATIONS.md` §7).

## 3a. Worker reviews (`/admin/reviews`)

Reviews from workers we placed, in their own words. A review shows on the website (Success stories, and the
homepage) only after you approve it, and only if the worker ticked "You may show my review on your website".
Needs `candidates.manage`; sending on WhatsApp also needs `candidates.view_contact`.

1. **Ask.** When a CV reaches **Departed**, the worker appears under **Ask for a review** (or open the CV page →
   **Ask for a review**). Tap **Send on WhatsApp**: WhatsApp opens with the worker's own number, a short message
   and their private link. **Copy link** sends it another way. The card shows who asked and when, so nobody asks
   twice. A link works for 30 days; if it expired, send a new one from the same card.
2. **The worker** opens the link (no account), taps 1 to 5 stars, writes a few words in any language, checks the
   name to show (for example "Ravi K."), trade and country, and chooses whether we may show it. One review per CV.
3. **To approve.** Read each review. **Approve** puts it on the website; **Reject** keeps it off (you can still
   approve it later under **Not shown**). A yellow note means the text may contain a phone number, email or link:
   do not approve it if those should not be public. Reviews without permission are marked **Private feedback**:
   read them, then tap **Done, keep private**.
4. **Published.** **Hide from website** takes a review down at once (for example when the worker asks); **Show
   again** puts it back.

Never write, edit or invent a review, and never offer anything in return for a good one. Every step is audited.

## 3b. Trade test and training bookings (`/admin/bookings`)

Dates with a fixed number of seats, for a trade test (for example a 6G pipe welding test) or a training day.
Workers book one seat on the website at `/book` (no account); travel agencies and companies book several seats
at once (up to 20 per booking). Two people can never take the last seat. Needs `recruitment.assessments` (Training
Coordinator, Recruiter, Operations Manager); phone numbers also need `candidates.view_contact`.

1. **Open a date:** **New date** → trade test or training, title, trade, date, start (and end) time, seats, what
   to bring. Leave **Place** empty for our office. **Fees** only if there is a fee: type it exactly as people
   should read it, with the currency. Never charge a candidate for a trade test that is part of a job application.
   For training, pick the course: its page on the website then shows **Book a training seat**.
2. **Share it:** **Share on WhatsApp** (list or date page) sends the booking link to your groups. The date shows on
   `/book` at once, with "N seats left" (or "Full").
3. **New bookings** arrive in the bell and (with the phone number) in the business inbox email. Each person gets a
   booking code (`VSG-BKG-000123`), the date, time, place, what to bring and an "Add to calendar" file. The same
   mobile number booking the same date again gets its existing booking back (with the same name; under another
   name the page only says the number is already booked, and asks them to WhatsApp you). Send booking details only
   to the number that booked.
4. **Someone phoned or walked in?** **Add a booking** on the date page.
5. **On the day:** **Print attendance sheet** (one line per seat, a signature column and spare lines for
   walk-ins; on a phone choose Save as PDF). Mark each person **Came** or **Did not come**; **Cancel** frees the
   seats, **Book again** takes them back if they are still free. **Download Excel** exports the list (same masking
   and logging as other exports).
6. **Close for booking** stops new bookings (existing ones stay); **Open for booking again** reverses it. **Edit**
   changes the details; seats can never go below what is booked. If you change the date, time or place, the
   page shows a WhatsApp button per person with the new details.
7. **Cancel date** asks for a reason (staff only). Every booking on it is cancelled and the page lists the people
   to tell, each with a WhatsApp button that opens a message with the reason. A cancelled date cannot be reopened:
   open a new date.

Every booking, status change and slot change is audited; viewing phone numbers, printing and exports are logged.

## 3c. Referral rewards (`/admin/referrals`)

Anyone (a worker or an agent) gets a personal link at `/refer` with their name and mobile number, for example
`https://<domain>/r/7KQ2MX`, and shares it on WhatsApp. A friend who opens it and sends a CV within 30 days counts
as referred. When that CV reaches **Departed**, the referrer's reward is **Due**. Needs `candidates.manage` (mobile
numbers also need `candidates.view_contact`).

1. **Set the reward wording once:** Settings → **Referrals** (needs `settings.manage`). Write it exactly as visitors
   should read it, with the currency. Leave it blank and `/refer` shows no amount: never promise a reward that the
   owner has not decided.
2. **Rewards due now** (top of the page) lists who to pay, oldest departure first. **WhatsApp referrer** opens a
   prefilled message. Pay only the person with the referrer's mobile number (call or WhatsApp first to confirm).
3. **Mark paid:** type the amount, **choose the currency** (there is no default) and add a note such as the UPI
   reference. One payment per referred CV. **Undo payment** removes a record made by mistake (it is audited).
4. **Referred without the link?** (walk-in, WhatsApp, Excel import) **Add a referral**: the CV reference
   (`VSG-CV-000123`) and the referrer's code. If the CV already had a referrer it moves to the new one, and the
   message names the old one. **Remove referral** takes a CV off a referrer. Both are refused once a payment is
   recorded; undo the payment first.
5. **Referrers** tab: name, mobile, code, how many sent a CV, placed, due and paid (totals per currency). Search
   by name, code or mobile number (paste it as WhatsApp shows it, for example `+91 98765 43210`). Someone who
   lost their link: find them here and tap **WhatsApp** (the message includes their link).
   **Block** a referrer who sends fake CVs or spam: their link stops working and they cannot be paid until you
   **Unblock** them. "Same number as the referrer" on a row means the person referred themselves: decide before
   paying.
6. **Download Excel** exports the tab you are on, with its filters (same masking and logging as other exports).

**Not counted** (tab and tile): a CV that came with a code but does not count, for one of three reasons: the
friend used the referrer's own number, we already had a CV for that number, or the referrer already has
`referrals.monthly_limit` counted friends this month (Settings → Referrals, "Friends counted per referral link each
month", default 10). Only counted CVs keep the code, so a not-counted CV cannot be marked paid until you check it and
**Add a referral** by hand (refused for the referrer's own number or a number already counted). Unknown or paused
codes are dropped. The **Referral** card on a CV page shows the outcome. The **Source** filter and column say where a
link was made: the `/refer` page, the People Portal (`/talent/refer`, verified phone, switch `talent.refer_friend`) or
a placed worker's check-in link; Referrers shows "This month n / limit". Worker pages show no reward wording; the
referrer's People Portal account gets an in-app note when a counted friend applies (no friend's name or number).

Referrers check their own list at `/refer` with their mobile number and code. They see only each friend's first
name and last initial, trade, a simple stage (CV received, In progress, Placed abroad, Closed) and the reward status;
never phone numbers, documents or staff notes. The referred person never pays anything.

## 3d. Workers abroad: help requests, contract problems and family contacts

Workers who travelled (CV status **Departed**) get a safety check-in on WhatsApp on the days set in Settings,
Recruitment (`/admin/checkins`). Three things build on it. All need `candidates.manage`; full phone numbers also need
`candidates.view_contact`. Each has its own switch in Settings, Modules (Recruitment), and the worker pages are in
English, Hindi and Telugu.

1. **Help requests** (`/admin/help-requests`) — the one urgent queue. A worker presses **I need help** on their
   check-in link or under **Urgent help** in the People Portal; a family member presses **We cannot reach them** on
   their private page. Everyone with `candidates.manage` is alerted at once (in the app and by email; SMS and WhatsApp
   only when set up), the business inbox gets a copy with the phone numbers, and a banner shows on the home screen.
   Open the request, press **Take it**, then call or WhatsApp the worker with the buttons on the page. Add notes as
   you go; when it is done choose what happened, write what you did and press **Resolve**. If nobody takes a request
   within `help_requests.remind_after_minutes` (default 30), everyone is reminded once. A worker has one open request
   at a time: pressing again adds to it.
2. **Contract problems** (`/admin/checkins/contracts`, card in the Worker check-ins tabs) — until a worker answers
   it, each check-in (and the People Portal home) asks "Is your job and pay the same as your contract?". **No** or
   **Not sure** opens an item and alerts the team; the worker's own words stay in the Command Centre. Talk to the
   worker first, then the employer or agency, and close the item with what you found (**Mark resolved**). An answer
   given on a call goes in with **Record an answer from a call** on the CV page.
3. **Family contacts** (`/admin/family-contacts`, and the card on the CV page from the Visa stage) — up to two family
   members per worker. Read the consent wording to the worker and tick the box only if they agree; workers can also
   add or remove contacts on their check-in page and in the People Portal. The family gets a welcome message and a
   short message each time the worker checks in safely, with a private link. Messages go by SMS only when SMS is
   switched on and set up; otherwise they wait under **To send**: press **Send on WhatsApp** (the message opens in the
   family's language). Contacts are deleted `family_contacts.keep_days` after travel (default 730).

From a help request or a contract problem you can add the employer to the **employer watch list** (§8). Never share
a worker's words, a family's number or a contract answer with the employer or a partner.

## 3e. Returning workers (`/admin/returning-workers`)

Workers we placed (CV status **Departed**) tell us in the People Portal (**Your next job**, from a card on their home
page) that they are back and want a new job, or when their contract ends. After a call, record the same in the
**Returning worker** card on the CV page. Needs `candidates.manage` (switch `ops.returning_workers`); the
**WhatsApp** button also needs `candidates.view_contact` and is logged.

- **Available** lists who can start now or soon, **Coming back** lists workers still abroad with a recorded contract
  end (soonest first), **Closed** keeps the outcome. Each row shows the work history from our own records:
  placements, employer feedback, safety check-ins and Venkat Sai assessments (never a certification).
- When a worker says they are back, everyone with `candidates.manage` is told and the business inbox gets a copy
  (never the worker's phone or note). `returning_workers.remind_days_before` days before a recorded contract end
  (default 45, 0 = off) the worker is reminded in the People Portal and the team gets a daily list.
- Available returning workers come first among CV matches with the same score and carry a badge there.
- A new job is always a new CV: when the worker applies again, close the record as **Redeployed** and link the new
  CV. Other outcomes: not looking, found a job elsewhere, cannot reach, other.
- Open records nobody touched for a year are closed automatically; closed records are deleted a year after closing.

## 3f. WhatsApp messages to many people (`/admin/whatsapp`)

Send the same message to a group from your own WhatsApp, one chat at a time. Nothing is sent automatically. Needs
`candidates.manage` and `candidates.view` (switch `ops.whatsapp_batches`); opening chats also needs
`candidates.view_contact`, and every opened chat is logged. People from a booking slot also need
`recruitment.assessments`.

- Start a batch with **WhatsApp many** on a requirement's or poster's matches, **WhatsApp these people** on a
  shortlist, **WhatsApp everyone booked** on a booking slot, **WhatsApp available workers** on Returning workers,
  **WhatsApp these** on a filtered Applicants list, **Message with a template** on a CV page, or **New batch**.
- Tick the people (at most `whatsapp_batches.max_recipients`, default 100), choose a template and its language
  (English, Hindi or Telugu) and fill in the values it asks for. People who opted out, have no usable number, share a
  number with someone above, got the same template in the last `whatsapp_batches.repeat_gap_days` days (default 3),
  or are under 18 (job alerts) are left out with the reason.
- In the queue press **Open WhatsApp**: the chat opens with the message typed in. Send it, then press **Sent**, or
  **Skip** with a reason. **Replied STOP** and **Wrong number** put the number on the opt-out list. Each staff member
  can open `whatsapp_batches.daily_opens_per_staff` chats a day (default 150).
- **Close batch** when you are done. Batches close by themselves after 14 days and are deleted after
  `whatsapp_batches.keep_days` (default 365).
- **Templates** (`/admin/whatsapp/templates`): six standard templates (Hindi and Telugu pending native-speaker review)
  can be reworded per language; staff with `notifications.templates` add, edit and archive templates. Never ask
  workers for money for a job, and never promise a visa, a salary or a job. **Opt-outs**
  (`/admin/whatsapp/opt-outs`) lists numbers that asked us to stop; the one-tap WhatsApp button on requirement matches
  honours it too.

## 3g. Monthly salary checks (`/admin/checkins/salary`)

Each month, workers abroad tell us whether last month's salary came in full and on time. Needs `candidates.manage`
(switches `ops.worker_checkins` and `ops.salary_checks`); sending on WhatsApp also needs `candidates.view_contact`
and is logged. No amounts are ever asked for.

- On `salary_checks.day_of_month` (default the 15th) every worker abroad with a check-in link gets one question about
  the month before, on a private page in English, Hindi or Telugu. Workers with a verified People Portal account also
  see it on their home page. Asking stops when they are back, their recorded contract has ended, or after
  `salary_checks.max_months` months (default 24).
- **To send**: press **Send on WhatsApp**; WhatsApp opens with the question and the private link. Months without an
  answer close after 35 days.
- **Late**, **Not paid** or **Paid less** shows under **Problems**, alerts the team and shows on your home screen.
  Talk to the worker first, then the employer or agency, and resolve the item with what happened (paid, partly paid,
  still not paid, no real problem, or the worker asked us not to act). An answer given on a call goes in with
  **Record what the worker said** on the CV page.
- **By employer** shows each employer's answers for the last 12 months; from there you can add an employer to the
  watch list (§8). Never tell the employer what a worker answered.
- Rows are deleted 24 months after their salary month (open items stay until resolved).

## 3h. Office calendar (`/admin/calendar`)

Every dated thing the office already tracks, in one calendar: interviews, test and training days, travel,
requirement dates, contract ends, passport expiries, help requests, lead follow-ups, your own tasks and public events.
Switch `ops.office_calendar`; you only see dates from pages your role can open. It sends nothing and changes nothing.

- Choose **Month**, **Week** or **Agenda** and move with **Previous**, **Today** and **Next**; the buttons above the
  calendar show or hide kinds of dates. **Still open from earlier** counts open help requests, your overdue tasks
  and overdue lead follow-ups. Press an item to open its
  page and do the work there. Times are in your time zone from Account security, else India time.
- **Calendar link** (`/admin/calendar/link`, switch `ops.office_calendar_feed`): a private link that adds the calendar
  to Google Calendar (Other calendars, From URL), Outlook (Add calendar, Subscribe from web) or an iPhone (Add
  Subscribed Calendar). It carries reference codes and kinds only, never names or phone numbers, and leaves out help
  requests. Keep it private. **New link** ends every older copy; **Stop link** ends it. A link works for 365 days and
  calendar apps refresh it every few hours. Admins with `users.security` see every working link and can stop one.
- **Office closed** (switch `ops.calendar_holidays`, needs `site.office_hours`): closed days and special hours from
  Office hours (`/admin/settings/office-hours`) show as all-day items to every staff member ("Closed: Diwali",
  "Special hours: Diwali, 9:00 am to 1:00 pm", with the public note). Only staff with `settings.view` can press them
  to open Office hours. Calendar links can carry them (holiday names are public office text).
- Interview, skill assessment and mobilisation dates follow the Command Centre area switches (`admin.interviews`,
  `admin.assessments`, `admin.mobilisation`): an area switched off takes its dates off the calendar too.

## 3i. Token queue for interview and test days (`/admin/queue`)

Token numbers for people waiting at the centre. Needs `recruitment.assessments` (switch `ops.walkin_queue`; the door QR
also needs `ops.walkin_queue_self_service`). Nothing is sent by SMS, email or WhatsApp.

1. **Open a queue:** **Start a queue** (or **Start token queue** on a test or interview date's page, which fills in the
   date and place): date, place, an optional heading for the TV (never an employer's name) and the counters or rooms (1 to 12).
   One queue per date and place.
2. **Give tokens** on the day: from a booking (also the token card on a booking's check-in page), or type a walk-in
   (this also makes a booking). **Door QR**: print the poster and open the door; people scan it, type a first name and
   mobile number with consent, and get a token page on their phone. Link a door walk-in to a booking from the desk.
   Their full number needs `candidates.view_contact` and the view is logged.
3. **Call next** at a counter once its current token is **Served**, **Did not come** or **Skip**. **Back to waiting**
   puts a token at the end of the queue.
4. **TV:** open the display link on the waiting-room screen and press **Start display**. It shows token numbers and
   counters only, never names or phone numbers. **New link** stops every older copy of the display or door link (for
   example a photo of the poster); links also end at midnight of the queue's date.
5. **Close the day:** waiting and called tokens become "not seen" and the page shows the day's counts. Queues left open
   are closed by the daily task. First names, phone numbers and network hashes are cleared after
   `walkin_queue.keep_days` (default 30); numbers and statuses stay for the counts.

## 3j. Command Centre home: the Today board (`/admin`)

The home page opens with **Today**: your tasks due today and overdue, today's interviews, trade tests and training,
the token queue, call-backs to make, open help requests, salary and contract problems, documents to review and stuck
medical or visa steps. You see only the lists your role can open, and each block follows its own feature switch.
Every line opens the page where the work is done; a slot line also has **Badges** when day badges are on. The quick
actions row starts the everyday jobs; all the numbers and every shortcut are below the board. Switch
`ops.today_board` off and the home shows the previous tiles-first page.

## 3k. Weekly owner report (`/admin/reports/weekly`)

One week (Monday to Sunday) or one month, in India time, with each figure next to the same figure for the period
before and the change. Open it from the menu (Weekly report) or the Owner overview (needs `dashboard.view`; switch
`reports.owner_weekly`). It opens on the last full week; **Week** or **Month**, **Previous** and **Next** choose another
period (up to 24 months back). The current week or month shows "so far" and is compared with the same days of the
period before.

- Numbers come only from our own records. Money is shown per currency and never added together. You see only the
  sections whose lists you can open; figures of switched-off features (document requests, interview scores, worker
  stories, staff tasks) are left out. Click a figure to open its list. **Print** prints only the report;
  **Download PDF** saves it.
- **Monday email:** Weekly report, **Email settings** (needs `settings.manage`; also the "Owner report" group in
  Settings): switch on "Email the weekly report every Monday" and tick up to 20 staff who can see the report. Each
  person gets the main counts of the sections they can open, by email and in their notifications, with a link. The
  email never has money amounts or names. **Send me a test copy now** sends last week's email to you only. Staff can
  switch the email off for themselves in their notification settings. Off by default.

## 3l. Staff performance (`/admin/reports/staff`)

For managers with the team view (`tasks.team`) and `dashboard.view`; switch `reports.staff_performance`. Choose Week
or Month; Previous and Next move one period; the current period shows "so far" and is compared with the same days of
the period before. Each row is an active staff member; each cell shows this period, the period before in brackets and
the change. Press a column heading to sort, a number to open its list (only lists you can open are linked).

- What is counted: CVs moved to a new stage (different CVs the person moved; arrival is not counted); CVs added
  (Excel imports plus CVs added one by one); bookings made for someone (not cancelled); call-backs handled (an outcome
  saved); tasks done; tasks overdue now (no comparison); Employer Portal interviews arranged; CVs moved to Selected;
  results recorded at interview days; CVs moved to Departed; help requests closed; WhatsApp chats opened in a batch.
- Not counted: CVs people or partners sent themselves, stages the system set, People Portal placements that departed,
  and calls or WhatsApp messages outside a batch. The numbers show activity, not the quality of anyone's work: use
  them to talk about workload, never as targets or rankings. Each opening of the page is written to the audit log.

## 3m. Tasks and follow-ups (`/admin/tasks`)

My tasks has **Today**, **Overdue**, **Upcoming**, **Done** and **Created by me**. Team leads (`tasks.team`, given to
administrators and operations managers) also have **Team**: each person's open and overdue tasks, their list and
reassigning. Switches `ops.staff_tasks` and `ops.staff_tasks_summary` (the morning summary).

- On a CV, employer, requirement, booking date or help request page, the card **Tasks and follow-ups** lists the open
  tasks on that record. **Tomorrow**, **In 3 days** or **Next week** reminds you at the morning hour; **More options**
  sets the time, the person, the priority and a repeat. Use reference codes in titles; never write phone numbers,
  passport numbers or health details.
- **Snooze** (In 1 hour, Tomorrow morning, Next Monday morning, Pick a time) moves the due time; the team sees how
  often a task was snoozed and when it was first due. A repeating task (every day, Monday to Saturday, every week,
  every month) makes the next one when it is marked done; choose "Does not repeat" to stop.
- You see your own tasks, the tasks you created and the tasks on records you can open. Only the creator, the assignee
  and team leads can change a task. Every morning (Settings, Recruitment: `staff_tasks.summary_hour`, default 9:00 in
  your own time zone) staff with tasks or lead follow-ups due today or overdue get one message with the numbers only;
  it is part of "Approvals and assigned work" in their notification preferences. Reminders come
  `staff_tasks.remind_minutes_before` (default 60) minutes before the due time. Finished and cancelled tasks are
  deleted after `staff_tasks.keep_done_days` (default 365).

## 3n. Ask a worker for documents (`/admin/document-requests`)

Needs `candidates.manage`; switch `ops.document_requests`. On a CV or candidate page, the **Document requests** card
asks for the papers still missing (passport pages, photo, certificates, licences, experience letter, medical report,
police clearance and others): tick them, add a short note, choose English, Hindi or Telugu, then send it with the
WhatsApp button (the number is revealed and logged) or **Copy the link**. From a requirement, **Ask for documents**
asks everyone on its employer shortlists; the interview score results link to it for each selected person.

- The person opens a private link (no account needed; People Portal users also see it at
  `/talent/document-requests`) and uploads each paper. Review each upload: **Accept** (it is added to the CV or
  profile documents), **Ask again** with a reason, or **Not needed**. **New link** ends the old one; **Stop link** ends
  it now. One open request per person; children are refused.
- Settings, Recruitment: `document_requests.link_days` (14), `reminder_days` (3), `max_reminders` (2; People Portal
  accounts only) and `keep_days` (180; closed requests and never-accepted uploads are then deleted).

## 3o. Employer interview score sheets (`/admin/bookings/<id>/scores`)

Needs the bookings permission; switch `ops.interview_scores`.

1. Open the interview day in Bookings and press **Set up score sheet**. Tick what the employer scores, add up to three
   of your own, order them and save. Once anyone is scored the criteria are locked.
2. **Share link**, then **Copy link** (or Send on WhatsApp to the requirement's contact). It works until the end of the
   interview day plus `interview_scores.link_days_after` (default 3). **Share again** makes a new link and stops the
   old one; **Stop link** stops it at once. Employer Portal members of the requirement's company who manage
   requirements can also score from their requirement page while the link works.
3. Paper: **Print blank sheets** (one person per page, plus spares), then **Type in scores** next to each person.
4. Results: each person's scores, average, the employer's decision, note and interviewer. **Apply** sets the booking
   result (for Selected, tick "Also move CV … to Selected"). "Changed since applied" means the employer changed their
   decision afterwards.
5. Group bookings are never on the sheet: add each worker as an individual booking at the desk. People under 18 are
   never shown to the employer. Scores are never shown to the worker and are deleted after
   `interview_scores.keep_months` (default 24); the applied result stays on the booking.

## 3p. Worker stories (`/admin/reviews/stories`)

Needs `candidates.manage`; switch `site.worker_stories`. Placed workers share their own story from the People Portal
(**My story**) or their check-in link; ask a departed worker from the CV page (WhatsApp or check-in link).

- Tabs: To approve, Waiting for worker, On the website, Approved not shown, Not shown. **Approve** and tick where it
  shows (Worker stories page, the trade page, the country page; **Pin** puts it first), or **Reject** with a private
  note. Fix spelling only; to change wording, **Suggest a change** and the worker confirms or keeps their words
  (unanswered after `stories.confirm_days`, default 21, it closes as "no answer"). You can remove a photo.
- A story is public only after the worker's consent and your approval, with their first name or initials only. When
  the worker withdraws it, it comes off the website at once and its name, text and photo are erased. Rejected and
  withdrawn stories are deleted after `stories.closed_keep_days` (default 90). Never write or invent a story.

## 3q. Call-backs (`/admin/call-backs`)

Needs `candidates.manage`; switch `site.callbacks`. People who pressed **Request a call back** on the website (footer,
contact page, a job or requirement page; English, Hindi or Telugu, no account) wait here with the time window and
language they chose (India time, Monday to Saturday). **Due now** lists who to call in their window, **Overdue** those
whose window ended without a call; New are not due yet and "Called, next try later" wait for their next window.

- **Assign to me** so nobody calls twice. **Reveal** shows the number (also needs `candidates.view_contact`; every
  view is logged). After the call choose what happened: Reached, Wrong number and Not interested close it; No answer
  moves it to the next window and closes it after three calls; Follow-up call planned asks for the next day and time.
- **Make a task for me** adds it to your tasks; **Make or link a CV** (only when the person agreed on the call that we
  keep their details for jobs) links the CV with the same number or makes one with the trade you type. Employer
  enquiries also create or join a lead (`leads.manage`). Closed requests are deleted after `callbacks.keep_days`
  (default 90). Staff always say their name and that they call from Venkat Sai Global; the call is free.

## 3r. Medical and visa tracker (`/admin/medical-visa`)

Needs `recruitment.mobilisation`; switch `ops.medical_visa_tracker`. Website CVs at Selected to Ticket have a
**Medical and visa** card on the CV page. **Start tracking** (or **Edit steps**) and save each step as it happens:
medical centre, appointment and result (fit, unfit or repeat; never a diagnosis), visa applied and decided with the
visa number (stored encrypted; **Show** needs `candidates.view_documents` and is logged), visa stamping, emigration
clearance on eMigrate with its reference, and the ticket with the travel date and flight.

- The card shows the current step, a red **Blocked** badge for an unfit medical or a rejected visa, and **Stuck** when
  the step has not moved for `medical_visa.stuck_days` (default 10). When the steps are ahead of the CV stage,
  **Move CV to …** changes the stage (never by itself).
- The board (Recruitment menu, or the button on Mobilisation) lists every website CV at Selected to Ticket and every
  placement still being prepared, with filters for employer, requirement, step and stuck only; placements are edited
  on their mobilisation record. Medical appointments and travel dates also show in the office calendar under Travel.
- Workers see their travel steps (Done, Now, Later) with the appointment, centre and travel date on their Travel
  documents page, never staff notes, plus the reminder that Venkat Sai never charges a placement fee.

## 3s. Day badges and calendar files (`/admin/bookings/<id>`)

- **Print day badges (PDF)** on a booking date (switch `ops.day_badges`; needs `recruitment.assessments`, photos also
  `candidates.view`, two-factor sign-in): one badge per booked person, cut along the crop marks; the one-person
  **Badge** link prints a single badge. Photos come only from the person's own profile; write Telugu or Hindi names
  by hand. The QR opens the staff check-in page (it carries the booking code only and works until 2 days after the
  date). Every print is logged.
- **Add to calendar** (switch `site.booking_calendar`): on the booking confirmation, the entry pass and the People
  Portal home, workers save the date in their phone calendar in English, Hindi or Telugu, with the venue time in India
  time and the address. Off, only the English file on the confirmation stays.

## 3t. Free worker tools and look switches (Settings, Modules)

- **Worker tools page** (`site.worker_tools`, `/tools` and its header and footer links) lists every free tool for
  workers in English, Hindi and Telugu; each card follows its own switch. **Do I need emigration clearance (ECR)?**
  (`site.ecr_checker`) answers three questions in plain words with links to the official eMigrate and Ministry of
  External Affairs pages, and says "check on eMigrate" when unsure. **Gulf currency to rupees** (`site.currency_converter`)
  uses the exchange rates typed on the offer letter checker (`/admin/offer-check`); while no rate is set the page is
  not found, and a rate older than 30 days shows an "old rate" warning. Nothing the worker types is saved.
- Look switches keep the previous look when off: **Public website new look** (`site.new_look`), **People Portal home
  new look** (`talent.home_next_step`), **Employer Portal new look** (`employer.new_look`) and the **Today board**
  (`ops.today_board`). **Guided Post a requirement form** (`employer.guided_requirement`) gives employers the form in
  steps with a review and drafts; off, the one-page form.

## 3u. Switching anything on or off (`/admin/settings/modules`)

Every page, tool, menu link, home card, background task and notification has its own switch. The Modules page
groups them by area (Public website, People Portal, private links, Employer, Partner and Institution Portals, Command
Centre, Recruitment operations, Training, Commercial, Notifications, Analytics, Sign-in, Portals). Each row says in
plain words what people see and what happens when it is off, who changed it last, what it needs ("Needs: People
Portal"), the pages, menu links, tasks and notifications it controls, and a **Settings** link for its numbers and
texts. Search by name, page, menu link, task or key; **Only switched off** lists what is off. Each area has **Turn
all on** and **Turn all off** (asks first).

- **What off means.** Its pages show Page not found, its forms answer with the **Message for switched-off services**
  (editable on the same page, up to 200 characters), its links, cards, tiles and guide sections are hidden, its
  scheduled task does not run and its notifications are not sent (no personal data is logged). A switch also counts
  as off while a switch it needs is off (for example everything in the People Portal while the People Portal is off).
  Data is never deleted by switching off.
- **New switches.** Website: job board, Post a requirement, the Employers, Candidates, Partners, Agencies and
  Institutions pages, contact and support forms, search, share to the website, public figures, announcement banners,
  homepage blocks (path finder, manpower, training, destinations), services, industries, destinations, news, success
  stories and FAQs. People Portal: job alerts, saved jobs, interviews, assessments, certificates and each home card
  (quick actions, checklist, chart, jobs, requirements, tools). Command Centre: owner overview and each home block
  (setup checklist, needs attention, at a glance, charts, lists, shortcuts). Employer: talent lists, pipeline,
  interviews, offers, reports, announcements. Partner: interviews, documents, performance, settlements, announcements.
  Institution: assessments, certificates, placements, reports, announcements. **Messages** in every portal. Background:
  interview reminders, staff reminders, document expiry alerts, training batch reminders.
- **Settings.** Website: homepage requirement posters and worker reviews to show (3 to 12, default 6). Command Centre:
  Today board items per block (3 to 20, default 5).
- **More switches (final sweep).** Website: **Language and region button** (`site.language_picker`, the globe in the
  header) and **Ask once on the first visit** (`site.language_first_visit`). Portals: **How to use guides**
  (`portals.how_to_use`: the guide pages, menu links, the ? button and the home cards in the People, Employer, Partner
  and Institution Portals; the Command Centre guide stays). Command Centre: **How to use card** on the home
  (`admin.home_how_to_use`), the Today board's **interviews, tests and training** block (`ops.today_board_schedule`)
  and **documents to review** block (`ops.today_board_documents`). Recruitment: **CV pack and visa pack PDFs**
  (`ops.document_packs`). **Browser push alerts** (`site.push_alerts`) now also stops new sign-ups and the job alerts
  sent when a requirement is published; people can still unsubscribe. Menu links in the Employer, Agency, Partner and
  Institution Portals now hide while their page is switched off, and a website breadcrumb to a switched-off page shows
  as plain text.
- **Change history** (`/admin/settings/modules/history`) lists every switch change (switched on or off, rules
  changed, whole-area changes) with when and by whom, filtered by area or switch. It is kept in the audit log and never
  purged.
- **Always on (core and legal).** Home, About, contact details, We never charge candidates, privacy policy, terms,
  cookie policy and preferences, data rights, grievances, sign-in and account security and privacy requests never sit
  behind a switch. Data deletion and retention tasks run even while their feature is off.
- Changing switches needs **Toggle modules and feature flags** (`settings.flags`); anyone with `settings.view` can
  look.

## 3v. Post everywhere (`/admin/social`)

When something is published on the website, it can also be posted to our **Facebook Page**, **Instagram**
(feed, and a story with each feed post), our **Telegram channel**, and **Google** is told about new and removed job
pages. Job sites without an API (Naukri, Naukrigulf, Indeed, Apna, WorkIndia, Shine, foundit, LinkedIn, Facebook
groups, WhatsApp) get a **share kit** instead. Switches: Modules, area **Post everywhere** (`social.posting` is the
parent of everything except the share kit). Nothing is posted until the owner connects an account.

- **Posted to** (`/admin/social`, `content.view`): every post the website sent or tried to send, with its status
  (Queued, Sending, Posted, Failed, Skipped, Cancelled), the reason and a link to the post. Filter by channel, status
  and item. **Retry** and **Cancel** need `content.publish`. Waiting posts are sent every 5 minutes
  (`social.send_queued`) within each account's 24-hour limit; a failed post is tried again
  `social.max_attempts` times, `social.retry_minutes` apart, then staff with `content.publish` get the in-app alert
  **A post failed** (switch `social.failure_alerts`). Rows older than `social.keep_days` (default 365) are deleted
  daily; the posts on Facebook, Instagram and Telegram stay.
- **One post per item per channel.** Publishing again, unarchiving or approving again never posts twice; use Retry on
  the same row. Posting never blocks or undoes publishing.
- **Social accounts** (`/admin/social/accounts`, view `settings.view`; connect, test, disconnect and test post
  `settings.integrations`): connect each account, **Test connection**, **Send a test post**, and the limits (Facebook
  25, Instagram 50 (Instagram's own limit, stories count), Telegram 50, Google 200 a day). Tokens and keys are
  encrypted, never shown again, never logged; they cannot be changed from the general Settings page. A channel that is
  switched on but not connected is logged as Skipped with the reason.
- **Social captions** (`/admin/social/captions`, `settings.manage`): one template per kind of item, plus lines added
  to every post: the **no placement fee line** (always added), our **registration line** (only a registration we hold
  and have checked; blank = none), hashtags, an extra Telugu or Hindi line, and the background colour around the poster
  picture. Salaries are shown exactly as written, with their currency.
- **Also post to** ticks (switch `social.publish_ticks`): on the requirement poster form and on the page of each news
  or blog post, event, public notice, worker story and our own training batch, before it goes live; afterwards a
  **Posted to** card shows each channel's status. **Defaults** (`/admin/social/defaults`, `settings.manage`) set which
  channels are ticked for each kind of item. Off: no ticks or card, and items post to their defaults. Each kind has
  its own switch (`social.post_requirements`, `_news`, `_events`, `_notices`, `_stories`, `_training`). Worker stories
  start with no channels and are posted with the trade, country and link only, never the name, words or photo.
  Partner announcements are never posted.
- **Google job ping** (`social.google_indexing`, `social.post_jobs`): job pages are sent to Google's Indexing API when
  published (`url_updated`) and when closed or archived (`url_deleted`). IndexNow and the sitemap work as before.
- **Share kit** (`social.share_kit`): **Share kit** button on each published requirement poster
  (`/admin/requirements/posters/<id>/share-kit`, `content.view`): the poster in square, story and landscape sizes
  (padded, never cropped; made on download, not stored) and a ready text per site with **Copy** and **Open site**.
  **Share kit sites** (`/admin/social/share-kit`, `settings.manage`): switch sites on or off, edit names, posting
  pages, texts and picture sizes, add our own sites. Built-in sites can only be switched off. The no-fee line and the
  link are always in the text.
- **Tracking links** (`social.share_kit_links`): each site gets `/go/<site>/<poster>`, which counts visits per poster,
  site and day (numbers only, once per visitor an hour, link previews not counted), remembers the site in the
  `vsg_via` cookie (the site key only, `share_kit.link_days` days, default 7) and opens the requirement page. A CV sent
  in that time records the site (`cv_submissions.share_site`), so the kit shows visits and CVs per site. Off: plain
  links, nothing counted, `/go/` is not found.
- **Owner setup** (once; full steps in `src/modules/social/adapters/README.md`):
  - **Facebook and Instagram:** be an admin of the Page; make Instagram a professional account linked to the Page;
    create a Meta app (Business) with Facebook Login for Business and Instagram; get a long-lived Page token with
    `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`, `instagram_basic`,
    `instagram_content_publish`; save the Page ID, Page token and Instagram account id, then Test connection. Until
    Meta's app review and Live mode, only the app's admins can post.
  - **Telegram:** create a bot with @BotFather, add it to the channel as an admin who can post, save the token and the
    channel (`@name` or `-100…`), then Test connection.
  - **Google:** verify the site in Search Console, turn on the Web Search Indexing API in a Google Cloud project, make
    a service account and download its JSON key, add its email as an **Owner** in Search Console, upload the key,
    then Test connection.
  - **Cookie policy:** add `vsg_via` (which job site link was opened, site name only, up to `share_kit.link_days`
    days, used to count CVs per site) to the cookie policy page.

## 3w. Admin power tools (website text, look, form questions, scheduled tasks, notification rules)

Each tool has its own switch in Modules; switched off, the website and the office work exactly as before and nothing
saved is deleted.

- **Website text** (`/admin/content/text`, view `content.view`, save drafts `content.edit`, publish, revert and
  discard `content.publish`; switch `site.text_overrides`): replace headings, intros and buttons of public pages in
  English, Hindi and Telugu without a code change. Pick a page area, type the new text, **Save draft**, **Preview**
  (switch `site.text_preview`: only you see your drafts on the real pages for `public_text.preview_minutes`, default
  60), then **Publish**. **Revert** brings back the original text; **History** lists every change. Plain text only (no
  HTML, at most 2000 characters), and a text must keep the same `{placeholders}` as the original. The no-fee lines of
  the safety pages can be reworded but never left blank. Page headings and intros at the top of pages have their own
  switch (`site.text_overrides_heroes`). Hindi and Telugu typed here are shown as typed by staff; have a fluent
  speaker check them. Odia and Arabic pages keep the original text. Homepage hero and sections, pages and site
  settings are still edited in Content.
- **Website look** (`/admin/content/look`, view `content.view`, changes `content.publish`, a logo upload also
  `media.manage`; switch `site.look_controls`): **Colour preset** (`site.theme_presets`; only sets whose computed
  contrast passes WCAG AA can be chosen, the standard set is today's look), **Logo** (`site.custom_logo`; an image
  from the media library with its text for screen readers; it cannot be deleted from the library while in use;
  **Remove** goes back to the standard logo) and **Homepage layout** (`site.home_layout`; move sections up or down
  and hide them; it never shows a section that a switch or Content > Homepage hides; the hero, latest requirements,
  banners, destination rails and the closing and contact bands stay where they are).
- **Form fields** (`/admin/settings/forms`, view `settings.view`, changes `settings.manage`; switch
  `forms.custom_fields`, one switch per form: `forms.custom_fields_cv`, `_requirement`, `_callback`): add extra
  questions (text, number, choice, date, yes/no; required or optional) to Send your CV, Request workers and Request a
  call back (that form also in Hindi and Telugu, with wording typed by staff). At most
  `custom_fields.max_per_form` (default 10) active questions per form. A question's kind and key never change;
  questions are archived, never deleted. Questions about passport, Aadhaar, religion or caste are refused: never ask
  for sensitive personal data. Answers are stored on the submission (deleted with it), show on the CV, requirement and
  call-back pages in an **Extra questions** card (staff only, the record's own permission) and in Excel downloads
  (`forms.custom_fields_export`: extra columns in the CV submissions download, and a download per form for requirement
  and call-back answers). They are never sent in messages.
- **Scheduled tasks** (`/admin/system/schedule`, `system.jobs`; switch `system.task_panel`; also a tab of System):
  every background task with its switch or pause, last run and result, next run and the last 7 days. **Run now**
  queues a run at once. **Pause** (needs `settings.flags` too) holds a task without a switch of its own for 1 to 30
  days or until **Resume**; a task with a switch is turned off in Modules instead. Tasks that delete old personal data
  can only be paused for days, at most `background_tasks.max_pause_days` (default 7), and resume by themselves.
  **History** (`/admin/system/schedule/history`, switch `system.task_history`) lists each run (start, length, result,
  first line of the error; never personal data), kept `background_tasks.history_days` (default 90) days.
- **Notification rules** (`/admin/notifications/rules`, `notifications.templates`; the **Rules** tab of
  Notifications): per message, each channel Standard / On / Off and which staff roles get staff alerts
  (`notifications.event_rules`). Rules only narrow: they never reach someone who turned that kind of message off or a
  channel switched off for the whole website, and required messages (security, legal, urgent help) are never switched
  off. **Quiet hours** (`notifications.quiet_hours`, `notifications.quiet_hours_start` 21 and `_end` 8, office time):
  SMS, WhatsApp and phone push of non-urgent messages wait until the end; in-app and email are not held. Same start and
  end hour = no quiet hours.
- **Phone alerts** (`/admin/phone-alerts`, any active staff for their own phones; switch `notifications.staff_push`,
  needs the push keys): turn on push alerts on this phone and pick events (new CV, call-back request, help request,
  requirement from the website, document uploaded); only events your permissions allow. The alert shows the event and
  the reference code only, never a name or number. At most `staff_push.max_devices` (default 5) phones per person.
  Turning off public job alerts in the same browser also stops its staff alerts; turn them on again here.
- **Sharing a document to the app** (`site.share_documents_staff`): staff who may post requirement posters and share
  a PDF or Word file (a demand letter) from WhatsApp or Files land on **Post requirement** with the file held privately
  for 2 hours and the message filled in. The file is never posted or public. **Keep with a requirement**
  (`requirements.manage`, `ops.employer_papers`) saves it as an employer paper (PDF or scans only; save Word files as
  PDF first). Off: documents go to the visitor choice page as before.

## 3x. Worker guides, office hours and branding

Each part has its own switch in Modules; switched off, the page, card, PDF or email is exactly as before and nothing
saved is deleted.

- **English for work** (`/tools/english-for-work`, switch `site.work_english`; card on `/tools`): English words and
  short phrases for safety, every day at work and twelve trades, with the Hindi and Telugu meaning and how to say it.
  Printable (whole page or one trade). **Flashcards** (`site.work_english_flashcards`) practise in the browser;
  `work_english.flashcards_per_round` (Settings, default 10, 5 to 50) cards per round. The page words can be edited in
  Website text ("English for work"); the word lists are code content. Nothing is stored.
- **Practical guide on Gulf country pages** (`site.country_guides`, inside `/jobs-abroad/<country>` for UAE, Saudi
  Arabia, Qatar, Kuwait, Oman and Bahrain; city pages link to it): weekend, money, heat safety and help from India
  (Indian embassy and consulates, MADAD, eMigrate). A country rule (weekend, summer midday break) is shown only with
  the official government page it was checked on; otherwise the guide says "ask your employer, it is written in your
  contract". Hindi and Telugu and the language switch follow `site.country_guides_languages`. Words: Website text
  "Practical guide on Gulf country pages". The currency converter link shows only while a rate is set for that
  currency.
- **India and Gulf time converter** (`/tools/time-converter`, switch `site.time_converter`; card on `/tools`): the
  time now in India and the Gulf country, and good times to call home. `time_tool.call_from_hour` (7) and
  `time_tool.call_until_hour` (22) are the family's usual waking hours in India time, the planner's starting values.
  Nothing is stored.
- **Office hours and holidays** (`/admin/settings/office-hours`, view `settings.view`, changes `settings.manage`;
  switch `site.office_hours`): type the weekly opening hours (a day is open only with both times), then add closed days
  (festivals, public holidays) or days with special hours; one row per date, past rows are kept. While on and the weekly
  hours are set, `/contact` shows an hours card instead of the hours text from Content, and an **Open now / Closes
  soon / Closed now** badge (`site.open_now`; "closes soon" `office.closing_soon_minutes` before closing, default 30).
  Upcoming dates listed: `office.holidays_ahead_days` (default 30). Holiday names and notes are public: never personal
  data. The footer and the homepage keep the Content hours text.
- **Trade icons** (`site.trade_icons`): our own icon per trade on the `/trade-jobs` cards and in the hero of trade and
  country-trade pages; off, the wrench and no badge. **On the homepage** (`site.trade_icons_home`): the trade rows of
  "Where our people work"; off, the hard hat on every trade.
- **Letterhead and emails** (`/admin/settings/branding`, view `settings.view`, changes `settings.manage`; master switch
  `brand.look`): one letterhead (logo, office address and contact line from Content, Site settings) on
  **certificates and letters** (`brand.letterhead_documents`), **day packs and employer shortlist PDFs**
  (`brand.letterhead_packs`) and **the owner report and attendance sheets** (`brand.letterhead_reports`), and the
  refreshed **notification email** (`brand.email_refresh`: logo, contact line, your footer line; the reason, preferences
  and unsubscribe links are always kept). Settings: `letterhead.tagline`, `letterhead.registration_line`,
  `letterhead.footer_line`, `letterhead.show_contact`, `email_look.footer_line`, `email_look.show_contact`. Blank lines
  are not printed. Type a registration or licence line only for one we hold and have checked. **Download a sample
  letter** shows the letterhead as set now; the page also previews a sample email. Sign-in emails, the backup email,
  invoices, ID cards and merged CV or visa packs keep their own layout.

## 3y. Notices, pipeline board, office expenses and more worker tools

Each part has its own switch in Modules; switched off, the page, card or form is exactly as before and nothing saved
is deleted.

- **Notice board** (`/admin/announcements`, permission `announcements.manage`; switch `notices.board`): an
  announcement gets a **type** (general, office closed, new drive, deadline; a "Type" column in the list) and optional
  **Hindi and Telugu wording** typed by staff (title, text, link label; a missing field shows the English). Partner
  requests stay general and English only. **Bar and banners in the visitor's language** (`site.notice_languages`):
  off, English for everyone. **Notices card** on the People Portal home (`talent.notices`, in the worker's language)
  and the Partner Portal home (`partner.notices`, English): published announcements for that portal (or Everyone)
  placed as "Portal banner" or "Notification centre", most important first, at most `notices.portal_max` (Settings,
  default 3, 1 to 10). People Portal notices are information, never marketing (minors use the portal); notices never
  hold personal data.
- **Pipeline board per requirement** (`/admin/requirements/<id>/pipeline`, reached from the "Pipeline board" card on
  the requirement page; needs `requirements.view` + `candidates.view`; switch `ops.requirement_pipeline`): everyone
  on the requirement in six columns, **Shortlisted, Interviewed, Selected, Medical, Visa, Travelled**, from employer
  shortlists, interview days (needs `recruitment.assessments`), website CVs and applications to its jobs; one card per
  person, the furthest column wins. Filters: name or code, trade, source, stage, stuck only, not going ahead. **Move
  buttons** (`ops.requirement_pipeline_moves`; off = view only) use the existing actions: CV status
  (`candidates.manage`) and application stage (`recruitment.manage`); the optional note replaces the note the worker
  sees. Interview results are recorded on the interview day; medical, visa and travel of a placement on its
  mobilisation record. A CV stage is the same for every requirement. Cards show no phone, email or documents. At most
  `requirement_pipeline.max_cards` people (Settings, default 300, 50 to 1000), newest first.
- **Office expense book** (`/admin/commercial/expenses`, Business menu and the Revenue & billing tab; permission
  `commercial.office_expenses`, held only by the Super Admin until the owner grants it in Roles; switch
  `commercial.office_expenses`): the office's own running costs (rent, power and water, internet and phone, staff
  travel, printing, repairs, advertising, government fees, bank charges, refreshments, other) and **cash into petty
  cash**. Per month: entries, spending by category and monthly totals with the petty cash balance, **always per
  currency, never added across currencies**; `office_expenses.months_shown` (default 12, 1 to 36) on the same page.
  Money spent for one requirement goes on that requirement (Costs and profit) so it counts once. **Receipts**
  (`commercial.office_expenses_receipts`: photo or PDF, private) and **Download Excel**
  (`commercial.office_expenses_export`, recorded in the audit trail). Removing an entry is soft and audited. Payments
  from workers never belong here.
- **Savings planner** (`/tools/savings-planner`, switch `site.savings_planner`; card on `/tools`): salary in one Gulf
  currency, monthly costs, money sent home, a goal; shows the saving per month and the months to the goal. Rupee
  figures are "about", at the exchange rates typed on `/admin/offer-check` with their date; with no rate set there is
  no rupee figure. Nothing is pre-filled, stored or sent.
- **Photo checker** (`/tools/photo-checker`, switch `site.photo_checker`; document scans `site.photo_checker_scans`;
  card on `/tools`): checks a passport photo or scan for file type, pixel size, file size and orientation in the
  worker's browser; nothing is uploaded. The limits are the office's own guidance (Settings, group "Photo checker":
  `photo_check.photo_min_px` 600, `photo_check.photo_max_kb` 1024, `photo_check.scan_min_px` 1000,
  `photo_check.scan_max_kb` 2048), never an official rule; the page links Passport Seva and eMigrate.
- **How it works** (`/how-it-works`, switch `site.how_it_works`; footer link): seven steps from applying to support
  abroad, each with what to keep ready and links to pages that are on. **On the homepage** (`site.how_it_works_home`):
  the workers section shows the seven steps; off (or in Odia or Arabic), the previous five-step section. **On the
  People Portal home** (`talent.how_it_works`): for adults who have not sent a CV or applied yet.
- **Words:** the savings planner and photo checker (scope "Savings planner and photo checker") and the journey steps
  (scope "How it works") are edited in Website text. The Hindi and Telugu of these tools, of the journey and of the
  notice card labels were written by developers and need a native speaker's review.

## 3z. Compare offers, worker questions, job cards, accessibility bar and table tools

Each part has its own switch in Modules; switched off, the page, card, bar or list is exactly as before and nothing
saved is deleted.

- **Compare two job offers** (`/tools/compare-offers`, switch `site.compare_offers`; card on `/tools`; rupee rows
  `site.compare_offers_rupees`): a worker types two offers (country, Gulf currency, pay, fixed allowances, own costs,
  hours, contract months, leave and six yes / no / not written questions) and sees them side by side in a table.
  "Higher" is marked only when both offers use the same currency; amounts in two currencies are never added or ranked.
  Rupee figures are "about", one per offer, at the dated rates typed on `/admin/offer-check` (no rate, no rupee row).
  The page never calls an offer genuine or safe and links to the offer checker. Nothing is stored or sent; print and a
  WhatsApp text (never the typed offer names) work in the browser. **Compare saved jobs** (`/talent/saved/compare`,
  switch `talent.compare_saved_jobs`): from Saved jobs, a worker with two or more open saved jobs picks two and sees
  them as the public job pages show them. Words: Website text scope "worker-compare".
- **Worker questions** (`/admin/questions`, Website menu; switch `ops.worker_questions`): workers ask a general question
  in the People Portal ("Ask a question", `/talent/questions`, switch `talent.worker_questions`; at most
  `worker_questions.max_open` waiting per worker, default 3, 1 to 10). The queue shows the topic, never the name;
  opening a question is logged. `support.manage` answers privately (the worker gets an in-app note with the topic only)
  or declines (the worker is asked to use Support); personal problems belong in Urgent help or Support. With
  `content.publish`, an answered question may be **published** on `/faqs/workers` (switch `site.worker_questions`; a
  card on `/faqs` and a footer link): staff type a rewritten question and answer in English, optional Hindi and Telugu
  (labelled as typed by our staff), and tick "I removed names, numbers and personal details". Take down hides it again.
  `candidates.view` shows the asker's account name on the detail page. Staff alert `question.received` has its own
  switch `ops.worker_questions_alerts`. The worker may Remove a question at any time; the daily task
  `worker_questions.purge` (runs even while switched off) clears the worker's own words from unpublished questions
  after `worker_questions.keep_days` (default 365, 30 to 1095) and deletes empty rows 30 days later. Words: Website
  text scope "worker-questions".
- **Job cards** (`/admin/requirements/posters/<id>/cards`, permission `content.view`; switch `social.job_cards`, story
  size `social.job_cards_story`, QR code `social.job_cards_qr`): a designed square (1080 x 1080) or story
  (1080 x 1920) picture of a published requirement poster for WhatsApp, Facebook, Instagram and job groups, with a QR
  code to the poster page or a share kit link. "Job cards" button on Requirement posters (published posters) and on the
  share kit page. Pay is shown exactly as written on the poster, the no placement fee line (Post everywhere defaults)
  is always on the card, and an apply-by date that has passed is left off. Settings, group "Job cards":
  `job_cards.max_trades` (default 6, 1 to 12) and `job_cards.footer_line` (blank = the website address). The card is
  English with a Latin font; the page warns when a poster field has other script. Pictures are not stored.
- **Accessibility bar** (switch `a11y.bar`; public website `site.a11y_bar`, People Portal `talent.a11y_bar`; each
  choice `a11y.text_size`, `a11y.high_contrast`, `a11y.simple_reading`): larger text, high contrast and simple reading,
  in English, Hindi or Telugu. The choice is kept only on the visitor's device in the `vsg_a11y` preference cookie
  (`a11y.remember_days`, default 365, 30 to 730); "Larger" text is `a11y.largest_text_percent` (default 125, 110 to
  150). Off, or with no choice made, the site looks exactly as before. **Cookie policy:** add `vsg_a11y` (accessibility
  choice only, strictly necessary preference, up to `a11y.remember_days` days) to the cookie policy page.
- **Command Centre table tools** (switch `admin.table_tools`; parts `admin.table_sticky_headers`,
  `admin.table_columns`, `admin.table_density`, `admin.table_saved_filters`): on Applicants and CVs, Candidates,
  Workforce requirements (table view), Jobs and Leads, a **View** menu next to the filters chooses columns and row
  density (comfortable or compact; `table_tools.compact_default` sets the office default), headings stay in view while
  scrolling, and **Saved filters** keep the current filters under a name (up to `table_tools.saved_filters_max` per
  list, default 10, 1 to 30). Each staff member's choices are their own; only filter settings are saved, never rows.
  Each list keeps its own view permission.
- **Words:** the Hindi and Telugu of the compare tool, worker questions and the accessibility bar were written by
  developers and need a native speaker's review.

## 3za. QR campaigns, print centre, campus drives, Get the app and the Partner Portal look

Each part has its own switch in Modules; switched off, the page, card or link is exactly as before and nothing saved is
deleted.

- **QR campaigns** (`/admin/campaigns`, Website menu; `content.view`, new and edit with `content.edit`; switch
  `ops.qr_campaigns`): one campaign per offline place we advertise (village poster, newspaper ad, ITI or college visit,
  pamphlet, wall painting, bus stand, walk-in drive, radio, WhatsApp group, other). Each has a short link `/q/<code>`
  (switch `ops.qr_campaigns_links`; off = page not found) and a QR code (PNG or SVG download). The link opens the
  campaign's landing page and adds one to the day's visit count (a number per day, QR or typed link; at most one per
  visitor per hour; link previews are not counted). With `ops.qr_campaigns_results` on, the `vsg_cmp` cookie (the
  campaign code only) is kept for `qr_campaigns.cookie_days` days (default 30, 1 to 90), and a CV, a new booking or a
  call-back sent in that time counts for the campaign. Paused or ended campaigns still open the landing page but count
  nothing. Codes are never reused and cannot change once something was counted. An optional cost keeps its own
  currency; cost per CV is shown only within that currency. **Poster** (switch `ops.qr_campaigns_poster`): an A4
  poster and a sheet of 12 stickers with the QR code, the short link, the poster line (`qr_campaigns.poster_line`,
  blank = "Scan to see jobs abroad") and the no-fee line; never salaries or promises.
- **Print centre** (`/admin/print`, Overview menu; any staff; switch `admin.print_centre`): one page to find the papers
  for a day or a week: day papers (booking lists, day badges, candidate packs, score sheets; `print.day_papers`),
  training papers (attendance sheets and certificates of attendance; `print.training_papers`), posters (token queue,
  Google review, requirement posters, job cards and QR campaign posters; `print.posters`), certificates and letters
  (bulk print of issued documents; `print.letters`) and the weekly owner report PDF (`print.reports`). It only links:
  each paper is still made by its own page with its own switch and permission, so a staff member sees only the papers
  they may open. The default dates are `print_centre.days_back` (7, 0 to 60) and `print_centre.days_ahead` (14, 1 to
  90); the date filter reaches further (at most 92 days at once).
- **Campus drives** (`/admin/campus-drives`, Network menu; `training.view`, changes with `training.manage`; switch
  `ops.campus_drives`): institutions ask for a drive from the Institution Portal (Drive requests, switch
  `institution.drive_requests`; earliest preferred date `campus_drives.request_lead_days` days from today, default 7).
  Staff get an in-app alert (`ops.campus_drive_alerts`) and **Schedule** the request (a campus drive owned by that
  institution; the institution gets an in-app note and email) or **Decline** it with a reason the institution sees. On
  a drive: **Make link** creates the student sign-up link `/drive/<link>` and its QR code (switch
  `site.campus_drive_signup`; valid 180 days; Stop link makes a new one necessary; Close sign-ups keeps the link).
  Students sign up without an account, in English, Hindi or Telugu, only if they confirm they are 18 or older; they
  never pay. Phone numbers are hidden until a logged reveal (`candidates.view_contact`); **Make applicant**
  (`candidates.manage`) turns a sign-up into an applicant in Applicants and CVs. A printable **sign-in sheet** is on
  the drive page and in the print centre. Record each result (attended, absent, selected, not selected) and
  **Share results** (switch `ops.campus_drive_results`): the institution sees name, trade, course, result and note of
  the students who agreed, never phone numbers, and gets an in-app note and email; Unshare takes them back. A daily
  task `campus_drives.purge` (runs even while switched off) deletes link sign-ups `campus_drives.keep_days` days after
  the drive (default 365, 90 to 1095); applicants made from them stay.
- **Get the app and offline tools** (public; switches `site.app_page`, `site.offline_tools` with
  `site.offline_practice_tests`, `site.offline_prep_guide`, `site.offline_phrasebooks`, `site.app_shortcuts`,
  `talent.install_app`): `/app` shows workers how to put the website on the phone's home screen (Android and iPhone);
  a card on `/tools` saves the free worker tools (public pages only, fetched without cookies) on the phone so they open
  without internet; `/offline` lists what is saved. Saved copies show the date they were saved and refresh after
  `offline_tools.refresh_days` (default 7, 1 to 30); switching `site.offline_tools` off removes them on the next
  visit. `site.app_shortcuts` adds shortcuts (Jobs, Send CV, Worker tools), an icon that fits every phone and the
  short name `pwa.short_name` (up to 12 letters, blank = our short name); off = the previous app manifest. The People
  Portal home shows an Install app card to adults. Words: Website text scope "Get the app and offline tools".
  **Cookie policy:** the policy page lists `vsg_cmp` (campaign code only) and the saved copies on the device.
- **Partner Portal look** (switches `partner.new_look`, `partner.submission_tracker`, `partner.conduct_reminders`):
  cleaner home, requirement and submission pages with a stage strip per candidate (off = the previous pages);
  **Submission tracker** (`/recruiter/tracker`, `partner.submissions.view`): each candidate the agency submitted in the
  last `partner_portal.tracker_months` months (default 12, 1 to 36) with its stage from submitted to departed and
  Venkat Sai's partner feedback, only the agency's own submissions; **Code of conduct reminder**: the key rules on the
  home and submit pages and a reminder to read the code again `partner_portal.conduct_reminder_days` after accepting
  (default 180, 30 to 730). The reminder never blocks work; a new version of the code must still be accepted.
- **Words:** the Hindi and Telugu of Get the app, offline tools and the campus drive sign-up page were written by
  developers and need a native speaker's review.

## 3zb. Search, duplicate CVs, export centre, website chat and branches

Each part has its own switch in Modules; switched off, the page, card, button or link is exactly as before and
nothing saved is deleted (merged CVs stay hidden, because they are merged).

- **Search** (`/admin/search`, first menu group; any staff; switch `admin.global_search`): one box for Applicants and
  CVs (name, reference, or 6+ digits of the phone), People Portal candidates, organisations, requirements, test and
  training dates, staff tasks and Command Centre pages. Each group has its own switch (`search.cvs`,
  `search.candidates`, `search.employers`, `search.requirements`, `search.bookings`, `search.tasks`, `search.pages`)
  and shows only what the staff member's permissions allow. **Ctrl+K** (Cmd+K on a Mac) or the Search button in the
  top bar opens the same search from any page (`admin.command_palette`). Results show names, references, titles,
  dates and a status only, never a phone, email, passport or note; searches are not stored. Settings, group "Staff
  search": `global_search.per_group` (results per group, 5, 1 to 20) and `global_search.min_chars` (2, 2 to 4).
- **Duplicate CVs** (`/admin/duplicates`, Recruitment menu; `candidates.manage`; switch `ops.duplicate_finder`): CVs
  that share a phone number, an email or a passport number. **Compare** shows two side by side; **Keep apart** stops
  the pair being offered again. **Merge** (`ops.duplicate_merge`): the kept CV keeps its name, phone, trade, stage and
  remarks, blank details are filled from the other CV, the other's remarks are added as "Merged from ...", and its
  linked records (documents, call-backs, tasks, referrals, check-ins and the rest) move to the kept CV. The other CV
  disappears from every list and its status page says to use the kept reference. **Undo** on the Merges tab puts everything back for
  `duplicates.undo_days` days (7, 1 to 30); then the daily task `duplicates.finalise` makes the merge final. A CV's
  page shows its possible duplicates (`ops.duplicate_cv_card`). People Portal accounts are never merged: an open
  duplicate profile flag has a **Compare** link (`ops.duplicate_profiles`) and is decided with Resolve as before.
- **Export centre** (`/admin/exports`, first menu group; switch `admin.export_centre`): every list download in one
  place (Applicants and CVs, People Portal candidates, pipeline applications, partner submissions, workforce
  requirements, referred CVs and rewards, resume requests, call-back requests), each with its own switch
  (`exports.list_*`) and the list's own permission. Choose the columns (`exports.columns`) and Excel or CSV (`exports.csv`); phone, email and passport masking and the download log stay as
  on the list's own button. **Weekly exports** (`exports.schedules`): a list, its filters, columns, format, weekday
  and hour (India time) and the staff who receive it. Each week they get an email and in-app notice with a link only;
  the file is made when they open it, with their own permissions, and nothing but the schedule is stored. Someone
  else's schedule can be changed only with `settings.manage`. Limits: `exports.max_schedules` (20, 1 to 50) and
  `exports.max_recipients` (10, 1 to 20).
- **Website chat** (`/admin/chat`, Engagement menu; read with `support.view`, reply, close and assign with
  `support.manage`; switch `site.live_chat`): a chat button on the public website; staff answer from the inbox. Every
  reply is typed by a person: no automatic answers. Turn on **Available for chat** in the inbox; the chat shows as
  online while someone available opened the inbox within `live_chat.presence_minutes` (5, 1 to 30). While nobody is
  available, visitors can still leave a message and are offered WhatsApp or a call back (`site.live_chat_offline_help`);
  with `site.live_chat_hours` (needs office hours set) no new chat starts outside office hours. Staff get an in-app
  alert for a new chat (`ops.live_chat_alerts`). Name and phone are optional (phone only with consent); numbers are
  masked until a logged reveal (`candidates.view_contact`). The daily task `live_chat.purge` (runs even while off)
  closes chats with no message for a day and deletes closed chats after `live_chat.keep_days` (90, 7 to 365). Other
  settings: `live_chat.greeting` (blank = the standard greeting) and `live_chat.poll_seconds` (10, 5 to 60). Chat
  labels are in English, Hindi and Telugu; Odia and Arabic visitors see English. **Cookie policy:** `vsg_chat` (a
  random code only, 30 days).
- **Branches** (`/admin/branches`, Administration menu; see with `settings.view`, change with `settings.manage`, staff
  with `users.manage`; switch `ops.branches`): our office locations with code, address, phone, WhatsApp, email and
  map link; one can be the main office (it cannot be closed). Closed branches stay on old records but are not offered
  for new ones. Nothing is added automatically: enter only real offices. Each staff member can belong to one branch.
  **Branch card** (`ops.branch_records`) on a test or training date, a token queue day and a CV; a new date or queue
  gets the branch of the person who opens it, and "Use this branch's address as the venue" fills the venue only when
  pressed. **Branch filter** (`ops.branch_filters`) on bookings, token queue and Applicants and CVs, shown once two or
  more branches are active. **Contact page** (`site.branch_contact`): active branches marked "Show on the contact
  page" under `branches.contact_heading` (blank = "Our branches"). **Summary** (`/admin/branches/summary`,
  `dashboard.view`; `reports.branch_summary`): counts per branch for `branches.summary_days` (30, 7 to 365). Office
  hours and the main contact details stay office-wide.
- **Words:** the Hindi and Telugu of the website chat were written by developers and need a native speaker's review.

## 3zc. Quotes, compliance, insurance and emergencies, online interviews and the accounts export

Each part has its own switch in Modules; switched off, the page, card, button or link is exactly as before and
nothing saved is deleted. Nothing here is seeded: every date, reference, number, link and fee is typed by staff from
real papers. The system never states a legal rule, due date, tax rate or guarantee.

- **Quotes** (`/admin/commercial/quotes`, Business menu after Invoices; see with `commercial.view`, write with
  `commercial.invoices`; switch `commercial.quotes`): a formal quote for one requirement in ONE currency (fee per
  worker for each trade, or fixed amounts), valid until a date, payment terms, optional advance and replacement
  period, terms and the tax wording you type. Every quote says workers never pay. The requirement page shows its
  quotes above the old Quotation card. **Share** gives a private link (`/quote/<token>`, `commercial.quote_links`);
  the employer types their name and a 6-digit code emailed to the quote's recipient to accept or decline. **Share
  again** gives a new link and stops the old one; **Stop link** stops it at once. **Employer Portal** (`/employer/quotes`,
  Company menu, `employer.quotes`): members with `employer.billing.view` see sent quotes; members with
  `employer.billing.manage` accept or decline. An answer alerts staff (`quote.responded`, `commercial.quote_alerts`).
  Accepting never approves the requirement, issues an invoice or activates a contract; it only copies the total to
  the requirement's quoted fee. Then **Make service agreement** (`commercial.quote_agreements`, a draft employer
  contract, then Activate) and **Make advance invoice** (`commercial.quote_invoices`, a draft in the invoice editor,
  issued there). A declined or withdrawn quote can be revised into a new one. Settings, group "Quotes":
  `quotes.valid_days` (30, 1 to 180), `quotes.link_days` (90, 7 to 365), `quotes.code_minutes` (15, 5 to 60),
  `quotes.code_tries` (5, 3 to 10), `quotes.standard_terms` (also editable on the quotes page).
- **Compliance calendar** (`/admin/compliance`, Administration menu after Branches; see with `settings.view`, change
  with `settings.manage`; switch `ops.compliance`): the company's own dates (registration renewal, GST, trade licence,
  insurance, bank guarantee, other) with reminder days, repeat, reference, issuing office, an optional amount with
  its currency, an official https link, the person in charge, notes and a proof file. Tabs Upcoming, Overdue, Done
  and not needed; **Done** on a repeating date makes the next one. The daily task `compliance.daily` sends a digest
  of dates coming up or overdue (`ops.compliance_reminders`, each date once per stage) to staff with `settings.view`
  and the person in charge. Open dates show on the office calendar as Follow-ups (`ops.compliance_calendar_dates`).
  Setting `compliance.remind_days` (30, 1 to 180).
- **eMigrate permissions** (`/admin/emigrate-permissions`, Recruitment menu after Requirements; see with
  `requirements.view`, change with `requirements.manage`; switch `ops.emigrate_permissions`): per requirement, the
  demand reference, permission number, status, dates, workers approved, an optional demand letter from Employer
  papers and a scan. The requirement page card compares workers approved with workers cleared (emigration "granted"
  on the medical and visa tracker or on the mobilisation; counted, never stored). Digest of approved permissions
  ending soon (`emigrate_permissions.expiry_digest`, `ops.emigrate_reminders`; runs inside `compliance.daily`, so it
  pauses while `ops.compliance` is off). Setting `emigrate.warning_days` (30, 1 to 120).
- **Insurance and PDOT** (`/admin/welfare`, Recruitment menu after Medical and visa; `recruitment.mobilisation`;
  switch `ops.worker_welfare`): on a CV (under travel steps) and a mobilisation (above Travel and arrival) record the
  insurance as printed (PBBY or another), policy number, insurer, the insurer's helpline and cover dates; PDOT on the
  CV (placements keep PDOT on the mobilisation checklist). The policy copy stays in CV documents or the mobilisation
  checklist. The system never decides who needs PBBY; the official pages are linked. A daily digest of policies
  ending soon (`ops.welfare_reminders`, codes and dates only). Workers see their own cover on the People Portal
  travel page (`talent.welfare_card`), policy number masked except the last 4. Setting
  `welfare.insurance_warning_days` (30, 1 to 120).
- **Emergency cases** (`/admin/emergencies`, Recruitment menu after Help requests; `candidates.manage`, every view
  logged; switch `ops.emergencies`): hospital, legal, death, missing, other. Each case has a checklist per kind
  (reminders only), official contacts (help lines, the Indian embassy, MADAD, eMigrate and the insurer's helpline from
  the worker's policy), an owner, a status and a timeline. Open one blank or from a help request
  (`ops.emergency_from_help`; the request's status is not changed). Staff alerts when a case opens or has no update
  for `emergencies.stale_hours` (24, 2 to 168; `ops.emergency_alerts`; code and kind only, never health, legal or
  death details). Task `worker_welfare.daily` runs both reminders, each behind its own switch.
- **Online interviews** (`/admin/online-interviews`, Recruitment menu after Test & training bookings;
  `recruitment.assessments`; switch `ops.online_interviews`): on an interview day page, paste the employer's meeting
  link (never made by the system), choose the employer's time zone and where workers join (our office or their own
  phone), give each booked person a time (shown in India time and the employer's clock), then mark Joined / No
  answer / Connection problem (Joined and No answer also set attendance). Reminders (`ops.online_interview_reminders`,
  task `online_interviews.reminders`): staff in-app `online_interviews.staff_remind_minutes` before (60, 10 to 1440) and
  one email to the employer `online_interviews.employer_remind_hours` before (24, 1 to 72; only when their email is
  filled in; times and numbers, never names). WhatsApp reminder links in the worker's language
  (`ops.online_interview_whatsapp`). The worker's entry pass shows their own time (`site.online_interview_pass`; the
  link only when they join on their own phone); the employer's score sheet shows the link and times by candidate
  number (`ops.online_interview_sheet`). Setting `online_interviews.default_minutes` (15, 5 to 120).
- **Accounts export** (`/admin/commercial/accounts-export`, Business menu after Office expenses; `commercial.reports`;
  switch `commercial.accounts_export`): pick a month (or up to 12 months) and download one Excel workbook with
  Invoices (`accounts.invoices`), Payments received (`accounts.payments`), Expenses (`accounts.expenses`; office
  expense rows also need `commercial.office_expenses`) and Totals per currency, or a Tally-friendly voucher CSV
  (`accounts.tally_csv`). Tax columns show only what was recorded on the invoice; no rate is computed. Currencies are
  never added or converted; void documents and petty cash top-ups never count. Nothing is stored except the audit
  entry. Settings, group "Accounts export": `accounts.sales_ledger`, `accounts.receipt_ledger`,
  `accounts.expense_ledger` (exactly as named in your Tally company; blank leaves the Ledger column empty) and
  `accounts.max_rows` (5000, 100 to 20,000 rows per sheet; totals are never cut).
- **Words:** the Hindi and Telugu of the worker insurance card and the online interview notes were written by
  developers and need a native speaker's review.

## 3zd. CV maker for workers, trade test records, attendance and leave, and the import centre

Each part has its own switch in Modules; switched off, the page, card, button or link is exactly as before and
nothing saved is deleted.

- **Free CV maker** (`/tools/cv-maker`, Worker tools card "Apply"; switch `site.cv_maker`): a short form in English,
  Hindi or Telugu (post applied for, personal details, experience abroad and in India) makes a PDF CV in the office
  layout, always in English. Free; nothing is stored while the worker only downloads. With `site.cv_maker_send` (also
  needs `site.quick_apply`) the worker can tick consent and send it: it arrives in Applicants and CVs as a new CV in
  "Received" with the PDF attached, like the Send your CV form (`cv.received` alert). Sending is never a fee or a
  condition. Optional passport-size photo (`cv_maker.photo`). People Portal (`/talent/cv-maker`, menu "Skills &
  growth", `talent.cv_maker`): filled from the worker's profile (never the passport number), with a link on the
  resume page; **Use as my profile CV** (`talent.cv_maker_profile_save`) replaces the uploaded CV after the worker
  confirms (employers' access to the old file ends). The paid resume service is separate and unchanged. Settings,
  group "CV maker": `cv_maker.pdf_per_hour` (20, 5 to 200), `cv_maker.footer_text` (≤ 120 characters; never a
  promise of a job or visa). The form words are editable in Website text (scope "Free CV maker").
- **Trade test records** (assessment page `/admin/assessments/<id>`, card above the result form; edit with
  `recruitment.assessments`, view also with `recruitment.view`; switch `assessments.test_records`): record the test
  piece (coupon number, base material, thickness, pipe diameter or empty for a plate, filler, inspector and date),
  up to 12 checks (visual, bend, radiography, ultrasonic, macro etch, fracture, other) each with its result
  (accepted, rejected, not done), report number and remarks, private photos and staff-only notes. Process, position,
  procedure reference, result and score stay on the assessment. With `assessments.test_record_print` (also needs
  trade test certificates) a record marked to print becomes page 2 of the trade test certificate, always saying it
  is a Venkat Sai test result and not an outside certification; `assessments.test_record_photo_print` adds the one
  photo you chose. `site.test_record_check` shows process, position, material, coupon number and each check's result
  on the public certificate check; never photos, notes, scores or inspector names. Type only what is on the real
  test papers. Settings, group "Trade test records": `test_records.max_photos` (6, 1 to 20),
  `test_records.page_title` ("Test record").
- **Attendance** (`/admin/attendance`, first menu group after Office calendar; every staff member; switch
  `hr.attendance`): one **Check in** and one **Check out** per office day (office time zone), an optional note, and
  your own days by month. Only the button time is kept (no location, photo or device). A check in is marked late
  `attendance.late_minutes` after the opening time on Office hours (15, 0 to 240; no office hours or 0 = never
  late). Staff with `tasks.team` see who is in today, correct a day with a reason (never their own) and download the
  month sheet as Excel (`hr.attendance_sheet`). Check in card on the Command Centre home
  (`hr.attendance_home_card`).
- **Leave** (`/admin/leave`, same menu group; every staff member; switch `hr.leave`): ask for a day, half a day or a
  date range with a kind and reason; working days are counted from Office hours and closed days. Staff with
  `tasks.team` approve or decline with a note (never their own request). Leave is never approved automatically and
  never refused because of the allowance number. Cancel while pending, or approved and not started. Approved leave
  shows on the office calendar as "On leave" with the name only (`hr.leave_calendar`; calendar links say "Staff leave"
  only). Notices (`hr.leave_alerts`): managers get new requests (`leave.requested`), the staff member gets the decision
  (`leave.decided`), in-app and email. Settings, group "Staff attendance and leave": `leave.max_days` (30, 1 to 90),
  `leave.notice_days` (0, 0 to 30; sick leave is never held to it), `leave.year_allowance` (0 = not shown; only a
  number to compare with). Kinds and reasons are seen only by the person and managers.
- **Import centre** (`/admin/imports`, first menu group after Export centre; switch `admin.import_centre`): import
  Excel files of employers and contacts (`imports.leads`, needs `leads.manage`; each row becomes a lead with source
  Import) or requirements (`imports.requirements`, needs `requirements.manage`; each row becomes a requirement with
  source Import and status Submitted for staff review, never approved or published, no notifications). Steps:
  download the template, fill it, **Check** (Ready, Possible duplicates by phone, email or company and contact, and
  Problems by Excel row, nothing written), tick the duplicates to add anyway, **Import**, download the rows to fix.
  Salary amounts keep the currency typed next to them (no currency = a problem row; never converted or added).
  Imported contacts are not marked as consenting to contact. The file is never stored. History shows each import;
  **Undo** (`imports.undo`) within `imports.undo_hours` (24, 1 to 168) removes only records nobody has changed since.
  Setting `imports.max_rows` (2000, 50 to 10,000; files up to 4 MB). The CV import stays on Applicants and CVs.
- **Words:** the Hindi and Telugu of the CV maker and of the test record check were written by developers and need
  a native speaker's review.

## 3ze. Job feed, Google Business Profile and LinkedIn, Telegram job alerts, care after flying, document scanner and site health

Each part has its own switch in Modules; switched off, the page, card, button, link or check-in is exactly as before
and nothing saved is deleted. Nothing here charges a worker; feed and alert texts always carry the no-fee line.

- **Job feed for free job sites** (`/admin/job-feed`, menu Website after Job widget, `content.view`; switch
  `site.job_feed`): one public XML feed `/job-feed/feed.xml` of the open published requirement posters (while
  `site.requirements` is on, still inside their apply-by window) and the live jobs on `/jobs` (while `site.job_board`
  is on), newest first. Expired, private and draft items and personal data are never included. Salary only while
  `job_feed.salary` is on and only when published, always with its currency, never converted. The description ends
  with the no-fee line and the registration line from Social captions (only when set). Each site has its own copy and
  switch (`job_feed.jooble`, `_careerjet`, `_talent`, `_adzuna`; the page's on/off buttons need `settings.flags`):
  `/job-feed/feed.xml?site=<key>` tags the apply links for that site. Submit the address with each site's own
  employer or partner form (the page lists the sites' home pages); whether a site accepts the feed is up to that
  site. `/job-feed` (`job_feed.list_page`) is a plain list of the same jobs. Settings, group "Job feed":
  `job_feed.cache_minutes` (30, 5 to 1440; new jobs appear after this wait), `job_feed.max_items` (500, 50 to 2000).
- **Google Business Profile and LinkedIn Page** (Post everywhere, §3v; switches `social.google_business`,
  `social.linkedin`, parent `social.posting`): two optional channels on the same queue, ticks, log, limits and
  retries. They are never ticked by default; staff tick them for one item at a time. Social accounts shows the setup
  steps and the redirect address: the owner saves the app's client ID and client secret, presses **Log in with
  Google** or **Log in with LinkedIn**, approves at the provider and, when the login manages several locations or
  Pages, chooses one (`settings.integrations`). Only encrypted tokens are kept, never a password; Disconnect also
  withdraws the login at the provider. Google needs its one-time Business Profile API approval; LinkedIn needs the
  Community Management API product; a LinkedIn login without a refresh token lasts about 60 days, then the card asks
  to log in again. Limits (Social accounts): `social.google_business_daily_limit` (10, 1 to 50),
  `social.linkedin_daily_limit` (20, 1 to 100). A failure uses the usual **A post failed** alert.
- **Telegram job alerts** (`/admin/telegram-alerts`, menu Website after Job feed; view `content.view`, connect and
  disconnect `settings.manage`, pause `settings.flags`; switch `telegram_alerts.bot`): workers open our bot, press
  **Start**, choose a language (English, Hindi, Telugu), up to 10 trades and up to 10 countries (none = any), and get
  each new matching published requirement poster (`telegram_alerts.requirements`) or job (`telegram_alerts.jobs`)
  with its link. `stop` ends it; `/settings` asks again. Make a bot with @BotFather and save its token on the page;
  the page sets the webhook with a new secret and shows the bot's state, counts and the last failure. Use a separate
  bot from the Post everywhere channel bot. **Pause all sending** switches `telegram_alerts.sending` (the bot still
  answers). Only chats that pressed Start get alerts, never groups. Only the chat id and the choices are kept (no
  names, usernames or messages); a worker who stops is deleted 30 days later and alert records after 90 days (daily
  task `telegram_alerts.cleanup`). A worker's data is removed by typing stop (no portal account is linked). The
  **Get job alerts on Telegram** link (`telegram_alerts.links`) shows under the push job alerts on `/requirements`
  and above the People Portal job alerts form. Settings, group "Telegram job alerts": `telegram_alerts.daily_cap`
  (5, 1 to 30 alerts per worker per day), `telegram_alerts.trades` (comma list; blank = the trades on open posters).
- **Care after flying** (switch `care.after_flying`, needs `ops.worker_checkins`; §3d): instead of the two classic
  check-ins, workers who travelled get an arrival check-in (reached safely, accommodation OK) and month 1, 3 and 6
  check-ins (safe and well, accommodation, salary on time, treated well), each with its own switch (`care.arrival`,
  `care.month_1`, `care.month_3`, `care.month_6`; the accommodation question `care.accommodation_question`). Worker
  check-ins (`/admin/checkins`, `candidates.manage`) shows the kind and filters by it. Month check-ins link to the
  salary question while salary checks are on. The check-in page shows the official embassy, MADAD and government
  help lines plus our own contact from `care.extra_contacts` (only a number or address you have checked). A worker
  with a People Portal account linked by verified phone is told when a check-in is due (`care.notify`: in-app, email
  and phone push; event `care.checkin_due`) and sees a card on the portal home (`care.portal_card`); everyone else
  gets the WhatsApp link from staff as before. **I need help** also makes one urgent staff task "Urgent help: <code>"
  (`care.help_task`, needs staff tasks). Answers are staff-only and never shown to employers. Settings, group "Care
  after flying": `care.arrival_day` (3, 1 to 30), `care.month1_day` (30, 20 to 45), `care.month3_day` (90, 75 to
  105), `care.month6_day` (180, 160 to 200); each day must come after the one before, otherwise that check-in is
  skipped. Off: the classic check-ins exactly as before; care rows already made are answered with the classic questions.
- **Document scanner** (switch `files.doc_scanner`; `talent.doc_scanner` in the People Portal: travel documents,
  document requests, profile papers; `site.doc_scanner` on private `/documents/<link>` pages and Send your CV
  documents): **Scan pages** next to an upload that accepts PDF. The worker takes or chooses photos, moves the four
  corners to the page edges, turns, brightens or makes it black and white, orders the pages and makes one PDF under
  the upload size limit, then presses Upload as before. Everything happens on the phone; nothing is sent until the
  worker uploads the PDF. Settings, group "Document scanner": `scanner.max_pages` (10, 1 to 20),
  `scanner.page_long_side` (1600 px, 1000 to 2400).
- **Site health watch** (System, `/admin/system`, `system.jobs`; card switch `system.health_card`): a free GitHub
  Actions check (`.github/workflows/site-health.yml`) every 15 minutes opens the home page, the jobs page and
  `/api/v1/health` (switch `system.health_route`; status, version and whether the database answered, never settings or
  errors). A failed run fails in GitHub, and GitHub emails the repository owner when their GitHub notification
  settings allow it; the site sends nothing. GitHub repository variables (Settings, Secrets and variables, Actions,
  Variables): `APP_URL` (the site address), `HEALTH_JOBS_PATH` (default `/requirements`), `SITE_HEALTH_CHECK` (`off`
  stops the check; set it when you switch the health route off). Setting `site_health.repo_url` (group "Site health")
  adds the **Open run history** link. GitHub pauses scheduled runs after 60 days without repository activity
  (re-enable on the Actions tab); on a private repository the check uses about 2,900 Actions minutes a month.
- **Words:** the Hindi and Telugu of the Telegram bot, the care check-ins and the scanner were written by developers
  and need a native speaker's review. All three are editable in English, Hindi and Telugu in Website text
  (`/admin/content/text`, §3w; scopes "Telegram job alerts (bot messages and link)", "Care after flying (worker
  check-ins)" and "Document scanner"): a published change reaches the next bot message, alert, check-in page or
  scanner. The stop words that end Telegram alerts stay as in the code whatever the text says.
- **Privacy policy starter text**: the starter privacy policy now also says what the Telegram bot keeps (chat number
  and choices only; deleted 30 days after stop), that care check-in answers are staff-only and never shown to
  employers, that scanned photos stay on the phone until the worker uploads the PDF, and that for our social accounts
  we keep only the providers' tokens, encrypted, never passwords. A live site keeps its published page: **owner
  to-do** — open Content, Legal pages, Privacy policy and paste the three new list items ("Telegram job alerts",
  "Check-ins after you travel", "Document scanner") after "Website chat", and the social accounts paragraph after the
  first paragraph of "How we protect it" (all from `src/modules/content/seed-content/legal.ts`), then publish.

## 3zf. Privacy data map, fuller data downloads, office holidays on the calendar and cookie text

Each part has its own switch in Modules; switched off, the page, button, download or calendar is exactly as before
and nothing saved is changed or deleted.

- **Data map** (`/admin/privacy/data-map`, menu Engagement after Privacy requests and a **Data map** button on
  Privacy requests; permission `privacy.requests`; switch `privacy.data_map`): one printable table of what each
  feature keeps (plain words and table names, never personal data), for how long and which scheduled task deletes it,
  with the feature's switch shown as On or Off. Periods come from the code: a setting (today's value, with a link to
  its settings group for staff with `settings.view`), a fixed number in the code (named), "While the account is
  open", "Kept by law" (the erase form's retention reasons) or "Kept until staff delete it" when the code has no
  automatic delete. Switching a feature off never stops its deletion task. Use it to answer "how long do you keep my
  data" and before changing a keep setting.
- **Fuller data download** (switch `privacy.download_more`, needs `privacy.self_service`): the worker's own JSON file
  (`/talent/privacy/download`) also lists their document requests (items asked, status, dates, the note shown to
  them), interview scores (day, trade, date, the scores per criterion, the decision and the result), call-back
  requests (topic, language, preferred time, status, dates) and medical and visa tracker steps (current step and
  dates). Never staff notes, link tokens, who called or scored, the interview employer, visa numbers, eMigrate
  references or flight details. Records are found by the account, the profile and the verified phone only. The staff
  export of a data request always holds the same four lists.
- **Office closed on the calendar** (switch `ops.calendar_holidays`, needs `ops.office_calendar` and
  `site.office_hours`): see §3h.
- **Cookie policy starter text**: the starter cookie policy now also describes the accessibility choices cookie, the
  job site links cookie and the staff text preview cookie (the website chat and campaign paragraphs were checked
  against the code). A live site keeps its published page: **owner to-do** — open Content, Legal pages, Cookie
  policy and paste the three new paragraphs ("Accessibility choices", "Job site links", "Staff text preview", from
  `src/modules/content/seed-content/legal.ts`) before "Website chat", then publish.
- **Wave 17 switches** (all on by default; Modules): website text for the landing pages and help pages
  (`site.text_overrides_landing`, `site.text_overrides_help_pages`); trade icons on cards and English for work
  (`site.trade_icons_cards`, `site.trade_icons_english`), tool icons (`site.tool_icons`), Partner Portal trade icons
  (`partner.trade_icons`); export centre lists (`exports.list_bookings`, `exports.list_pipeline`,
  `exports.list_training_batches`, `exports.list_audit_log`, `exports.list_office_expenses`,
  `exports.list_form_entries`, `exports.list_taxonomies`, `exports.list_analytics`); Command Centre areas
  (`admin.training`, `admin.assessments`, `admin.interviews`, `admin.mobilisation`, `admin.partners`, `admin.help`,
  `admin.google_reviews`); People Portal Find jobs and Apply (`talent.find_jobs`, `talent.apply`); portal Billing
  (`employer.billing`, `partner.billing`, `institution.billing`); this section's `privacy.download_more`,
  `ops.calendar_holidays` and `privacy.data_map`.

## 3zg. Landing page text, trade and tool icons, more export lists and the last switches

Each part has its own switch in Modules (listed in §3zf); switched off, the page or card is exactly as before and
nothing saved is changed or deleted.

- **Landing page text** (Website text, `/admin/content/text`, same permissions as §3w): the body of For employers,
  For partners, For agencies and For institutions (section headings, cards, steps, who can join, buttons;
  `site.text_overrides_landing`) and the headings and intros of Contact and FAQs (`site.text_overrides_help_pages`;
  the questions and answers stay in Content) can be edited in English, Hindi and Telugu with drafts, preview, revert
  and history. Links, icons and photos are not editable. The lines that state the no-fee promise can be reworded but
  never left blank.
- **Trade icons** next to the trades on requirement poster cards and job cards (public website and People Portal;
  `site.trade_icons_cards`), beside the trade word groups of English for work (`site.trade_icons_english`) and on the
  Partner Portal requirement cards (new look; `partner.trade_icons`). A job or poster that names no known trade gets
  the general toolbox icon. **Tool icons** (`site.tool_icons`): our own drawn icons on the worker tools page cards.
- **Export centre** (`/admin/exports`, §3zb): eight more lists, each with its own permission and switch — test and
  training bookings (phone and email masked without contact permission), requirement pipeline boards, training batch
  enrolments, the audit trail / security events / data-access log, the office expense book (owner only; each amount
  next to its currency, never added), answers to extra form questions (each form keeps its own permission), the
  reference lists in Settings (same columns as the import file) and website analytics (pseudonymous). Lists made of
  several sheets ask which one (log, form, reference list or dataset); a weekly export of one pauses while that
  sheet's switch is off.
- **Area switches**: Training, Assessment centre, Interviews, Mobilisation, Partner assignments, How to use and
  Google reviews in the Command Centre; Find jobs and Apply in the People Portal; Billing in the Company / Travel
  Agency, Partner and Institution portals. Off: the menu item and links are hidden, the pages say the area is
  switched off (staff with `settings.flags` get a link to Modules; outside portals show the `features.off_message`
  text), changes are refused and nothing is deleted. With Apply off, job pages show "Applying online is switched
  off" instead of the Apply button. Billing off never affects staff or individual buyers.
- The "page not found" pages of the Company, Partner and Institution portals now offer **Support** instead of How to
  use.

## 4. Approval centre (`/admin/approvals`)

One inbox for everything that needs a second person: employer, partner and institution **verifications**,
**job** publications, **requirements** from employers and the website, **testimonials and case studies**,
**media that shows people**, content publication requests from editors, **partner announcements**, **refunds**,
**subscription exceptions**, **partner settlements**. Open a request to see the submitted snapshot, then
**Approve**, **Request changes** (with a note) or **Reject** (with a reason). The submitter is notified of every
decision. Approval is the only way into delivery for requirements and the only way a testimonial goes live.

## 5. Support desk and grievances (`/admin/support`)

Requests from candidates, employers, partners and institutions and from the public support page (`/support`).
Each ticket has a **first-response deadline** from the support settings (`/admin/settings` → Support): urgent
4 h, high 8 h, normal 24 h, low 72 h. `/admin/support/new` records a phone call or walk-in as a ticket.

On a ticket (`/admin/support/<id>`): reply (public, goes to the requester) or add an **internal note** (never
shown), assign, set priority, change status, escalate, add tags, attach files. Your first public reply stamps
the response time and assigns the ticket to you. Resolving needs a short resolution summary; the requester can
rate it afterwards.

**Fake job or agent reports** (`/admin/support?category=fraud_report`; switch `site.staff_check`) come from the
public page `/verify-staff`. Reports where the worker already paid money are **urgent**, the others high priority. A
staff-only note says when the reported number or email belongs to someone on the Verify our staff list. The
reporter's contact details and screenshot are cleared from resolved or closed reports after `staff_check.report_keep_days` (default 365); keep a report open or on hold while the police or
a court still need the screenshot. With `ops.partner_trust` on, the form also has "A Venkat Sai sourcing partner or
agent asked me for money": such reports are linked to the partner (a staff-only note says how) and staff with
`partners.manage` are told. Call the candidate back from an office number before you contact the partner, and never
say who reported.

**Offer letter checks** (`/admin/support?category=offer_check`; switch `site.offer_check`) come from the public
`/check-my-offer` page when a worker presses **Send to our office**: the answers, red flags (high priority when
serious) and an optional employer name and note. Reply before they sign. The worker's contact details and text are
cleared `offer_check.keep_days` (default 180) after the ticket is resolved or closed. **Offer checker**
(`/admin/offer-check`, `settings.view`; saving needs `settings.manage`) holds the rupee rates for the take-home
calculator: one rate per Gulf currency, each with the date you set it; an **Old** badge shows after 30 days and a
blank rate removes that currency. With no rate the calculator is hidden. The page works while the switch is off, so
rates can be set before launch.

**Verify our staff** (`/admin/staff-check`; viewing needs `users.view`, changes need `users.manage`): the team
members the public check may confirm. Add a person only with their agreement: public name, role, and their official
phone numbers, emails and staff ID card numbers. The check confirms an exact match only, and only while the person is
shown and their staff account is active, so people who leave stop being confirmed. **Hide** someone who is away;
**Remove** them when they leave. The office numbers and emails from the site contact settings are confirmed for
everyone: never add them to one person.

**Grievances** (`/admin/support/grievances`) are formal complaints under the IT Rules and the DPDP Act. Mark a
ticket as a grievance (type: general, removal of unlawful content, impersonation or intimate content, personal
data, other) and it gets a `GRV` register number, at least high priority, an **acknowledgement deadline of
24 hours** and a **resolution deadline of 7 days** (72 h for content removal, 24 h for impersonation or intimate
content). The hourly SLA watch flags breaches, escalates and notifies the grievance officers. Timelines in force
are shown at the top of the register and come from the Privacy settings — confirm them with counsel, never
guess. The register needs the grievance permission (Compliance & Grievance Officer, Administrator, Super Admin).

## 6. Privacy (data) requests (`/admin/privacy`)

People can ask to **access/export**, **correct**, **delete** their data, withdraw consent, object, or nominate
someone (`/account/privacy`, `/talent/privacy`, and the public data-rights page). Each request has a **deadline
of 30 days** from creation (`privacy.data_request_sla_days`); the daily watch warns when one approaches it.

On `/admin/privacy/<id>`: assign, **verify identity** if the account has no verified email or phone (record how
you checked), **Start**, then **Queue export** (a private download the person gets by email, valid 7 days) or
**Queue erasure** (type `ERASE` to confirm), then **Complete** or **Reject** with a reason. Erasure anonymises
the account and deletes profile data but keeps what the law requires (invoices, placement and emigration
records, certificates, the grievance register, consent and audit logs) — the exceptions are written on the
request. Staff cannot process their own request, and staff accounts are not erased this way.

Privacy self-service extras (switch `privacy.self_service`; the legal requests above stay on when it is off): People
Portal users see **What we hold about you** (a printable summary), **Download as a file** (the same data as JSON), a
correction form for details they cannot edit themselves (legal name, date of birth, passport, trade test result, a
certificate we issued, a CV sent to the office), what we must keep before a deletion, and the grievance officer.
On the request page, correction requests show the picked details as chips; deletion requests show **What we must
keep** (worked out live) and prefill the records-kept text.

The staff export always holds the person's document requests, interview scores, call-back requests and medical and
visa tracker steps (a legal duty, no switch). The worker's own **Download as a file** holds them only while
`privacy.download_more` is on (§3zf). **Data map** (button on this page, switch `privacy.data_map`) lists what each
feature keeps and for how long (§3zf).

## 7. Requirements and the recruitment pipeline

- **Requirements** (`/admin/requirements`): manpower requests from the Employer Portal and the public form.
  Open one (`/admin/requirements/<id>`) to assign an owner, add a quotation, edit the lines (trade, count,
  salary), write internal notes. Approve it in the approval centre; then deliver role by role: link each line
  to a **job** and record how many are filled. Every status change notifies the employer.
- **Employer papers** (card on the requirement page; switch `ops.employer_papers`): **Add paper** for the demand
  letter, power of attorney, employment contract or any other paper, with its scan (PDF or photo, 4 MB), reference
  number, issue and expiry dates and attestation. Staff only (`requirements.view` to see and open, `requirements.manage`
  to add, edit and delete); never shown to employers, partners or workers. A requirement in delivery for work abroad
  shows **Missing papers** until the demand letter, power of attorney and contract are in. The **Papers** column on
  `/admin/requirements` shows expired, missing and expiring papers. A daily alert lists papers that expire within
  `employer_papers.expiry_warning_days` (default 30) or have just expired: ask the employer for renewed papers in time.
- **Costs and profit** (cards on the requirement page for staff who also hold `commercial.reports`): see §11.
- **Shortlist links** (Shortlists card on the requirement page; switch `ops.employer_shortlists`): **New shortlist**,
  add people from the CV matches or the CV search, check each card the employer will read, and **Confirm agreement**
  for every person (the link cannot be shared before that). Then **Share link** and **Copy link** (WhatsApp) or
  **Email link** to the requirement's contact. The employer needs no account and answers Interview, Maybe or Not
  suitable per person; the answers show on the shortlist and the team is alerted. Without a verified organisation or
  a current demand letter or power of attorney the employer sees initials and a profile sheet only, never full names
  or the CV pack. Contact details, passport pages and photos are never shared. A link works for
  `employer_shortlists.link_days` (default 14; **Extend** up to 90 days) and stops when the requirement closes;
  **Share again** or **Stop link** ends every older copy. Building needs `requirements.view` and `candidates.view`;
  changes need `recruitment.manage`.
- **Jobs** (`/admin/jobs`, `/admin/jobs/new`): review employer submissions, publish Venkat Sai-managed roles,
  keep listings current. Jobs past their deadline close automatically.
- **Candidates** (`/admin/candidates`): search every profile. Results are masked; revealing contact details or
  opening documents needs the permission and is logged with a reason. Candidate packs: `/admin/candidates/<id>/pack`.
- **Pipeline** (`/admin/pipeline`): every application across jobs and requirements. Move stages one by one or in
  bulk, share Venkat Sai-managed applications with the employer, export the list (`/admin/pipeline/export`,
  `?job=` for one job). Stage names come from the workflow at `/admin/settings/workflows`.
- **Interviews** (`/admin/interviews`, `/admin/interviews/new`): scheduled by employers or by Venkat Sai on their
  behalf; reminders go out automatically.
- **Assessment centre** (`/admin/assessments`): Venkat Sai trade, practical and theory assessments with their
  procedure reference — results are Venkat Sai assessments, never accredited certifications.
- **Mobilisation** (`/admin/mobilisation`, `/admin/mobilisation/<id>`): overseas joining after selection —
  checklist and secure documents, visa, medical, emigration clearance, **PDOT (Pre-Departure Orientation
  Training)**, travel and arrival, coordinator, instructions and notes. Workers see the candidate-visible items under
  **Travel documents** in the People Portal (switch `ops.travel_documents`), standard items in their language and
  items you add in your words; the coordinator (else everyone with `recruitment.mobilisation`) gets a notification
  when a worker or partner sends one.
- **Partner assignments** (`/admin/partners`, `/admin/partners/new`): which recruitment partners work which
  requirements and jobs, their submissions (`/admin/partners/submissions`, export), agreements, performance.
  Partners only see their own assignments and never Venkat Sai's commercial terms with employers.

## 8. Employers, partners and institutions

`/admin/organizations?type=employer`, `?type=recruitment_partner`, `?type=institution` list every organisation;
`/admin/organizations/<id>` shows its profile, members, documents, verification history and account manager.

**Verification:** an organisation completes its profile and uploads documents in its portal, then submits
verification; it arrives in the approval centre. Before approving, open the organisation, review each document
(mark it reviewed or rejected with a note) and, for partners, **verify the Recruiting Agent licence** (number,
expiry). Approve only what you have checked. Verified organisations get the "verified" mark and full portal
features; verifications and licences expire on their dates and the daily task warns before.

Other actions on the organisation page: **assign an account manager** (the staff member the organisation
hears from), **suspend** / **reactivate** (suspended organisations cannot post or submit), **expire** a
verification or licence, change a member's status. Users across all portals: `/admin/users`,
`/admin/users/<id>` (staff roles, status, sessions, two-factor reset; "Create staff user" on the list for new staff).

**Employer watch list** (`/admin/employer-watch`, the **Watch list** card on an employer's page; switch
`ops.employer_watch`): employers that workers or staff reported problems with. Internal only — never tell the
employer, a partner or a worker. **Watch** (`orgs.manage` or `candidates.manage`) shows a warning on the employer's
requirements, applications and CVs. **Do not send** (`orgs.manage`) also blocks the staff steps that move a worker or
a requirement forward for that employer: approving or resuming the requirement, adding or sharing workers,
interviews, offers, mobilisation and the CV stages from Selected to Departed. Pick the reason and write only the
facts. If one case is safe to go ahead, someone with `orgs.manage` presses **Allow** on that requirement, application
or CV and writes why. When the problem is fixed, **Clear flag** with a reason (Do not send can be kept on Watch).
Staff with `recruitment.manage` are told when Do not send is set or cleared. Flags are never deleted.

**Employer scorecards** (`/admin/employer-scorecard`, the **Scorecard** card on an employer's page, the
**Scorecard** link on watch-list rows; `orgs.view` or `candidates.manage`; switch `ops.employer_scorecard`): one
internal page per employer from our own records (workers placed, feedback, reviews, check-ins, help requests,
contract and salary checks, returning workers, the watch list, requirements and payments) with a signal and every
reason behind it. **Concern**: Do not send, a contract check closed as not fixed, `employer_scorecard.concern_workers`
different workers with a problem (default 3), or an invoice unpaid `employer_scorecard.overdue_concern_days` past due
(default 90). **Watch**: on the watch list, one worker with a problem, an invoice unpaid
`employer_scorecard.overdue_watch_days` past due (default 30), or invoices paid that late on average. Otherwise
**Good** if we placed someone there, else **Not enough history**. Problems count from the last
`employer_scorecard.lookback_months` (default 24). Only workers whose CV names the employer are counted; switched-off
sources are not read and the page says so. The signal never blocks, flags or sends anything: use the watch list for
that. Never show a scorecard to the employer or a partner.

**Training oversight** (`/admin/training`): every course (`/admin/training/courses`), batch
(`/admin/training/batches`, with an Excel export per batch), enrolment and certificate
(`/admin/training/certificates` — revoking a certificate marks the linked credential rejected and notifies the
holder) across institutions (`/admin/training/institutions`), plus Venkat Sai's own training.

**Training batches and attendance** (Venkat Sai batches only; switch `training.batch_attendance`): on a batch page set
the trade and timetable (class days and times; no days ticked = no fixed timetable); **Add learners** enrols people
from training bookings or CVs (`training.manage`). **Today's attendance** (`/admin/training/attendance`) lists today's
registers; the batch's **Attendance** tab takes any day: mark every trainee who had joined by that day (on leave is
left out of the percentage); a date in the future or outside the batch dates is refused. The same tab prints the A4
attendance sheet of names and marks (or a blank sheet for a paper register). **Trade test** schedules the final Venkat Sai trade test for the batch and records results
(`recruitment.assessments`); trainees see published results only, and it is never an accredited qualification.
**Certificates of attendance** (Attendance tab, `training.certificates`) are made for finished trainees at or above
`training.attendance_certificate_min_percent` (Settings → Training, default 0) and print the real figure with a note
that they record attendance only. Staff get a daily in-app note for class days without a saved register.

**Sourcing partner trust** (`/admin/partners/trust`, the **Trust** tab under Partners and a card on a partner's page;
`partners.view` to read, `partners.manage` to change; switch `ops.partner_trust`): each partner's public check state,
code of conduct acceptances, referred and departed candidates, money reports and complaints. Add a partner to the
public check on `/verify-staff` only with its agreement: public name, area, and the partner's own phone numbers,
emails and ID card numbers (start partner IDs with `VSP`; never office contacts). It confirms only while the partner is
listed and its verification is current; **Hide** it while a report is looked into. Partner members accept the code of
conduct (candidates never pay) at `/recruiter/conduct` before they can submit candidates; a new version of the code
means everyone accepts again.

## 9. Website content (CMS)

`/admin/content` lists the collections. Each entry is edited at `/admin/content/<collection>/<id>`; changes are
**drafts** until published, every save keeps a version, and you can compare or roll back versions.

- **Pages, services, industries, destinations, FAQs, news, blog posts, events, success stories, team members,
  gallery albums, videos, legal pages** — collections with their own fields. "Required" fields are required to
  **publish**, not to save a draft.
- **Singletons** (one entry each): **Site settings** (contact details, phones, email, **WhatsApp number**,
  **WhatsApp group link** — the "Join our WhatsApp group" buttons disappear when it is empty — address and map,
  social links, **grievance officer**, legal entity, footer text), **Homepage**, **Navigation**, **About**
  (facts, registrations such as GSTIN — only numbers you have verified).
- **Preview** before publishing: "Create preview link" gives a private link (default 60 minutes) that shows the
  draft on the real page with a preview ribbon.
- **Schedule** a publish or an unpublish date; the 5-minute task does the rest.
- **Testimonials and success stories** need recorded consent (date + evidence) and always go through the
  approval centre. **Client logos** need an approved logo permission (`/admin/content/logo-permissions`).
- **Media library** (`/admin/media`, `/admin/media/<id>`): upload images, PDFs and video links (YouTube/Vimeo).
  Every image needs alt text. Items that **show people start internal** and can only be made public after
  consent is recorded and a second person approves. Withdrawn consent takes the item offline everywhere at once.
- **Public statistics** (`/admin/public-metrics`): the website shows only **live counters** computed from real
  data or **manual figures that a second person approved** with evidence. Hidden figures never show. There is
  no way to publish an unapproved number.
- **Announcements** (`/admin/announcements`, `/admin/announcements/new`): banners and notices for the website and
  portals with audience, placement, start and end; they end automatically. Partners' announcements come through
  approval.
- **Practice test translations** (`/admin/content/practice-tests`, `content.view`; switch
  `site.practice_tests_languages`): which Hindi and Telugu practice tests are live, a printable review sheet per test
  and language, and the page text sheet. A translation goes live only after a native speaker who knows the trade
  signs its sheet and the developer records the review code; until then visitors see the test in English with a
  short note. Changing an English question takes its translations offline until they are checked again.
- **Interview and trade test guide** (`/prepare`, switch `site.prep_guide`; Hindi and Telugu
  `site.prep_guide_languages`; review sheet `/admin/content/prep-guide`, `content.view`): a free printable guide for
  workers, linked from /book, from interview and trade test booking confirmations and entry passes, from trade pages
  and from the footer. Hindi or Telugu goes live only after a native speaker signs the review sheet and the developer
  records its code; any later change to the English or the translation takes it offline until it is checked again.
- **Search** on the website only finds published content.

Improved default copy shipped with new versions is applied by an engineer with `npm run content:refresh`; it
never overwrites anything staff edited.

## 10. Leads and enquiries (`/admin/leads`)

Business prospects (employers, partners, institutions) and every message from the website contact form
(`/admin/leads/enquiries`, `/admin/leads/enquiries/<id>`). Assign, respond, mark spam, convert an enquiry into
a support ticket or a lead, record follow-ups with a next date — reminders go out automatically. Grievance
enquiries become grievance tickets immediately.

## 11. Commercial (`/admin/commercial`)

Amounts are always shown per currency and never added across currencies. Candidates are never charged for jobs.

- **Plans** (`/admin/commercial/plans`, `/new`, `/<id>`): employer, partner and institution plans with prices per
  currency and interval and limits per feature (job posts, team seats, candidate unlocks, …). Prices are data —
  nothing is hard-coded. Limits are only enforced when `commercial.enforce_limits` is on in `/admin/settings`.
- **Subscriptions** (`/admin/commercial/subscriptions`): each organisation's plan, period and renewal; staff can
  start one by hand (`/new`) and request exceptions (extend trial/period, reactivate) through approval.
- **Invoices** (`/admin/commercial/invoices`, `/new`, `/<id>`): draft → **issue** → paid. A **GST number** is
  assigned only at issue (`VSG/2627/000123`, consecutive per financial year); issued invoices are never edited —
  void and re-issue instead. Tax is automatic: no GST while the seller has no GSTIN ("Invoice" rather than "Tax
  invoice"); CGST+SGST within Andhra Pradesh, IGST for other states, zero-rated export for foreign buyers unless
  switched off. Due in 15 days by default. The printable document is at `/billing/invoices/<id>` ("Print or save
  as PDF").
- **Worker invoices** (`/admin/commercial/worker-invoices`, `/new`, `/<id>`): bill a travel agency or company for
  the workers we supplied, one line per worker ("Recruitment service charge - Name (Trade)"). Workers are never
  invoiced. On a phone:
  1. **New worker invoice** → choose who pays (search the name). `/new?org=<id>` opens it for one organisation,
     `/new?cv=<CV id>` ticks one worker (and picks the organisation the worker is marked as supplied to).
  2. Tick the workers. Only workers at **Selected, Medical, Visa, Ticket or Departed** appear; search by name,
     reference or the last 4 digits of the passport, filter by requirement or "only workers supplied to them".
  3. Enter the **amount per worker** once (it fills every ticked worker; change one line if it differs) and check the
     **currency** — it comes from the organisation's billing details; if they have none, choose it.
  4. **Issue invoice** (GST number, tax worked out automatically, the organisation is notified) or **Save draft**.
  If the organisation has no billing details yet, the page shows the form to add them; until then only a draft can
  be saved (the **Issue invoice** button appears once they are added). Missing GSTIN or address in **Seller
  details** is shown as a note. A worker already on a (draft or issued) invoice for the same organisation cannot be ticked again —
  void that invoice first if it was wrong. Saving the invoice marks the workers as supplied to that organisation.
  Open an invoice for **Download PDF** and **WhatsApp** (message to the organisation's number with the amount and
  where to download it); payments and voiding stay on **Payments and full record**. Organisations see these
  invoices with a PDF button under Billing (`/agency/billing` or `/employer/billing`).
- **Costs and profit** (`/admin/commercial/profit`; switch `commercial.requirement_costs`): what each client
  requirement cost and earned. **Add a cost** (category, amount and currency, date paid, who was paid, optional
  receipt) and **Count an invoice** for the requirement (only issued invoices to that requirement's employer; one
  invoice counts for one requirement) — here or in the Profit and Costs cards on the requirement page. Revenue is the
  counted invoices before tax, minus their credit notes; payments from workers and quotations never count. Profit and
  margin are shown per currency and never added across currencies. Views: **By requirement**, **By employer**, **All
  costs**, each with a date range and a CSV download (logged). Reading needs `commercial.reports`; adding costs and
  counting invoices needs `commercial.payments`. Removing a cost keeps it in the audit log.
- **Payments** (`/admin/commercial/payments`, `/new`): record bank transfers (UTR), UPI references, cheques and
  cash against invoices; online payments appear here automatically.
- **Refunds** (`/admin/commercial/refunds`): request a refund from a payment; a second person approves; a **credit
  note** with its own series (`VSGC/2627/000045`) is issued when it completes. Manual refunds need the reference
  and date.
- **Credit notes** are listed with invoices (document type filter). **Disputes** (`/admin/commercial/disputes`)
  record billing queries and chargebacks. **Coupons** (`/admin/commercial/coupons`).
- **Settlements** (`/admin/commercial/settlements`): placement fees owed to recruitment partners per period and
  currency, approved before they are paid.
- **Seller details** (`/admin/commercial/seller`): the legal name, address, GST state code (37) and **GSTIN**
  printed on invoices, plus bank/UPI instructions shown on unpaid invoices. Fill the GSTIN only when registered.
- **Tax rates** (`/admin/commercial/tax-rates`): the seeded India GST rows for services under **SAC 9985**
  (CGST 9 %, SGST 9 %, IGST 18 %) are marked "to be confirmed by finance" — open each and **Confirm** after your
  accountant agrees; add VAT/sales tax rows for other countries only when needed.

## 12. Notifications (`/admin/notifications`)

`/admin/notifications/templates` — the wording of every message by event, channel and language; preview with
sample data; versions are kept. `/admin/notifications/deliveries` — what was sent, to whom (masked), with status;
search an exact address to find a message. The dev outbox (`/admin/system/dev-outbox`) holds messages only
while email is in development mode.

## 13. Analytics (`/admin/analytics`)

Traffic, pages, sources, funnels, sessions, heatmaps and real-time views — only from visitors who **consented**
to analytics (`/cookie-preferences`). `/admin/analytics/settings` sets retention and which optional services may
load (Microsoft Clarity, GA4; both off by default and only with explicit consent). Exports at
`/admin/analytics/exports`.

## 14. Settings (`/admin/settings`)

Platform settings by group — Security, Privacy, Analytics, Commercial, Organisations, Recruitment, Platform,
Notifications (business inbox email), Resume service, Support (SLA hours). Changes apply immediately and are
audited. Security and Notifications need the Super Admin (`settings.security`): the business inbox receives every
new CV and, when no backup address is set, the daily backup of all business data.

- `/admin/settings/modules` — **feature flags**: switch portals, sign-in methods (Google, phone OTP, email OTP),
  services (internships, freelance, training, career services, the resume service and its online payment),
  employer self-serve jobs, subscriptions, online payments, email/SMS/WhatsApp notifications, analytics
  options, blog, events, gallery on or off without a code change. Every page, link, card, task and notification has
  its own switch, grouped by area, with change history and the message for switched-off services (§3u).
- `/admin/settings/security` — require two-factor for staff, password length, lock-out; lists staff without 2FA.
- `/admin/settings/roles`, `/admin/settings/roles/<id>` — staff roles and the role templates every organisation
  starts with; choose permissions per role.
- `/admin/settings/integrations` — which external services are configured (values are never shown) and the test
  e-mail button.
- `/admin/settings/taxonomies` — trades/job categories, skills, industries, countries, destination flags,
  languages, education levels; records are deactivated, never deleted. Exports per list.
- `/admin/settings/workflows` — application stages.
- `/admin/audit` (every action), `/admin/audit/data-access` (every reveal, download, export or share of personal
  data, with the reason), `/admin/audit/security` (lock-outs, quarantined files), `/admin/audit/export`.
- `/admin/system`, `/admin/system/tasks` — health and the background queue (see `OPERATIONS.md` §4).
- `/admin/system/backup` — the daily backup email and **Download full backup** (§14a, Super Admin only).

## 14a. Backup (`/admin/system/backup`, Super Admin only)

One Excel file with everything: CVs and applicants (S.No, Name, Trade, Passport No, Exp Abroad, Exp India, Email,
Phone, Applied for, Status, Source, Applied on, Preferred country, Passport expiry, notes, Code), requirement posters
with how many applied, job applications, manpower requests, booking dates and bookings, referrers and rewards paid,
worker reviews, leads, enquiries, companies and travel agencies, and resume requests. One sheet each, newest first.
Menu: **Administration → Backup**. Needs the "Configure security policies" permission (only the Super Admin role by
default); the Administrator role cannot open it.

1. **Download now:** tap **Download full backup (Excel)**. It takes a few seconds. Full passport numbers are in it
   only if you may see them; every download is recorded in `/admin/audit/data-access`.
2. **Daily backup email** (on by default): every morning the same file is emailed to the business inbox, with
   passport numbers cut to the last 4 digits. To send it somewhere else, type the address under **Send it to** and
   tap **Save**; leave it blank for the business inbox. Untick **Email a backup every day** to stop it.
3. **Check it works:** tap **Email a backup now**. If the page shows "The last backup email did not go out", the
   email settings need fixing (usually the Gmail app password, `OPERATIONS.md` §5.1); until real email is set up
   the page says "Backup emails are not sent yet".
4. **Recent backups** lists the last emails, failures and downloads.

Keep the backup emails in a private folder or label and move the files to a private Drive folder. Never forward a
backup or share it on WhatsApp: it has workers' names and phone numbers.

## 15. Roles, exports and who can see what

Staff roles (default set; edit at `/admin/settings/roles`):

| Role | Typical person | Can |
|---|---|---|
| Super Admin | Owner, lead engineer | Everything, including roles and security policy |
| Administrator | Office manager | Everything except changing roles and the security policy |
| Operations Manager | Recruitment lead | Organisations and verification, jobs, requirements, candidates (contact **and** documents, so full passport numbers), pipeline, interviews, assessments, mobilisation, partners, leads, CVs, resume requests, approvals |
| Venkat Sai Recruiter | Recruiter | Jobs (view), candidates and CVs with contact reveals (**not** documents or full passport numbers), pipeline, assessments, mobilisation, requirements (view), resume requests — no settings, no billing |
| Content Manager | Website person | Content, media, posters, announcements, public statistics, content approvals |
| Finance | Accountant | Plans, invoices, payments, refunds, settlements, reports, refund approvals |
| Support Agent | Helpdesk | Support desk (not the grievance register), users and organisations (view), delivery logs |
| Compliance & Grievance Officer | Grievance officer | Grievance register, privacy requests and consents, verification oversight, audit logs |

**Contact details and documents.** Lists are masked. Revealing a phone or email needs `candidates.view_contact`;
opening documents, CV files and **full passport numbers** needs `candidates.view_documents`. Every reveal,
download, export and share is written to `/admin/audit/data-access` with who, what and why. Reveal only when you
are about to act on it.

**Excel exports** (all logged, 5,000 rows maximum, same masking as the screen):
`/admin/cv-submissions/export`, `/admin/candidates/export`, `/admin/pipeline/export` (`?job=` per job),
`/admin/resume-requests/export`, `/admin/partners/submissions/export`, `/admin/training/batches/<id>/export`,
`/admin/analytics/exports`, `/admin/audit/export`, taxonomy exports at `/admin/settings/taxonomies/<kind>/export`,
and the costs and profit CSV at `/admin/commercial/profit/export` (audited; up to 10,000 cost lines).
The full backup (`/admin/system/backup/download`, Super Admin, every area, 20,000 rows per sheet) is logged the same
way. Employers only get aggregate reports. Keep exported files on the office computer, delete them when done, never
forward them on WhatsApp.

## 16. Never do this

- **Never charge a candidate for a job, an application, a placement or an "interview fee".** The only paid
  candidate service is resume preparation, and it is never a condition of anything. Overseas recruitment law and
  the platform's terms both forbid it.
- **Never publish a figure that is not approved** — no "10,000 placements" in a poster, page or post unless it is
  a live counter or an approved manual metric with evidence. No invented testimonials, logos or partnerships.
- **Never tell an employer which partner sourced a candidate**, and never share Venkat Sai's commercial terms with
  partners. The platform hides both; do not undo that on the phone.
- **Never mention the employer watch list outside the team**, and never pass on what a worker said in a help request
  or contract answer, or a family's number, to an employer or partner.
- **Never share a candidate's contact details, passport number or documents outside the platform without a
  logged reason** — reveal in the Command Centre (which logs it), use the WhatsApp/Call buttons, and send
  documents to employers through the pipeline share or the packs, not as loose forwards.
- **Never publish a photo showing a person without recorded consent** (media library) — posters with faces go
  through the media library, not the quick poster page.
- **Never edit an issued invoice** — void and re-issue. Never enter a GSTIN or registration you have not verified.
- **Never bypass the approval centre** for verifications, testimonials or refunds by asking someone to approve
  without reading the snapshot.
- **Never run database or seed commands against the live database** unless you are the engineer following
  `OPERATIONS.md` §3.
- **Never share your sign-in or the two-factor codes**, and never switch off "Require two-factor for staff".
