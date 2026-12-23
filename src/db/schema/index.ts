/**
 * Schema barrel — the single entry point used by the Drizzle client and drizzle-kit.
 * Order mirrors the layering in docs/DATA_MODEL.md (a file may only import from earlier layers).
 */
export * from "./_constants";
export * from "./taxonomy"; // 1
export * from "./core"; // 2
export * from "./identity"; // 3
export * from "./organizations"; // 4
export * from "./system"; // 5
export * from "./employers"; // 6
export * from "./partners"; // 7
export * from "./candidates"; // 8
export * from "./operations"; // 9
export * from "./jobs"; // 10
export * from "./training"; // 11
export * from "./recruitment"; // 12
export * from "./commercial"; // 13
export * from "./notifications"; // 14
export * from "./content"; // 15
export * from "./analytics"; // 16
export * from "./cv-submissions"; // 17
export * from "./resume-requests"; // 18
export * from "./push"; // 19
export * from "./referrals"; // 20 (refer-a-friend rewards)
export * from "./bookings"; // 21 (trade test and training seat bookings)
export * from "./worker-reviews"; // 22 (reviews from placed workers)
export * from "./issued-documents"; // 23 (interns, certificates and letters for interns and trainees)
export * from "./online-tests"; // 24 (online tests for courses)
export * from "./upi-payments"; // 25 (payments by UPI QR)
export * from "./worker-checkins"; // 26 (safety check-ins after departure)
export * from "./employer-feedback"; // 27 (employer feedback on placed workers)
export * from "./skill-videos"; // 28 (skill video links from workers and staff)
export * from "./worker-family-contacts"; // 29 (family contacts of workers abroad; before help-requests, which references it)
export * from "./help-requests"; // 30 (urgent help requests: the one staff queue, incl. family reports)
export * from "./contract-checks"; // 31 (contract check after arrival)
export * from "./employer-papers"; // 32 (employer papers per requirement)
export * from "./requirement-costs"; // 33 (costs and profit per requirement)
export * from "./employer-watch"; // 34 (employer watch list: flags and "allow anyway" exceptions)
export * from "./staff-verifications"; // 35 (verify our staff: who the public check page confirms)
export * from "./employer-shortlists"; // 36 (shortlist links for employers)
export * from "./worker-returns"; // 37 (returning workers: back from abroad, looking for the next job)
export * from "./whatsapp-messages"; // 38 (WhatsApp templates, send-to-many batches and opt-outs)
export * from "./salary-checks"; // 39 (monthly salary check for workers abroad)
export * from "./staff-calendar-feeds"; // 40 (office calendar: private calendar links of staff)
export * from "./walkin-queue"; // 41 (token queue for interview and trade test days)
export * from "./partner-trust"; // 42 (sourcing partner trust: public partner check and code of conduct acceptances)
export * from "./referral-attributions"; // 43 (refer a friend for workers: counted and not counted referrals)
export * from "./document-requests"; // 44 (document request links: per-item document requests for CVs and profiles)
export * from "./interview-scores"; // 45 (employer interviewer score sheets for interview days)
export * from "./worker-stories"; // 46 (worker stories with consent: /stories, trade and country pages)
export * from "./callback-requests"; // 47 (request a call back: public form and the staff Call-backs queue)
export * from "./travel-steps"; // 48 (medical and visa tracker: CV-track steps between selection and travel)
export * from "./social-posts"; // 49 (post everywhere: posting queue and Posted to log)
export * from "./social-post-choices"; // 50 (post everywhere: Also post to ticks per item)
export * from "./share-kit"; // 51 (share kit for job sites: visits per poster and site)
export * from "./public-text"; // 52 (website text overrides and their history)
export * from "./form-custom-fields"; // 53 (custom fields for the CV, requirement and call-back forms)
export * from "./task-runs"; // 54 (run history of scheduled background tasks)
export * from "./notification-rules"; // 55 (notification rules per event and staff phone push choices)
export * from "./office-hours"; // 56 (office holidays and special hours: contact page Open now, /admin/settings/office-hours)
export * from "./office-expenses"; // 57 (office expense book and petty cash: /admin/commercial/expenses, owner only)
export * from "./worker-questions"; // 58 (moderated worker questions and answers: People Portal, /admin/questions, /faqs/workers)
export * from "./staff-table-views"; // 59 (Command Centre tables: hidden columns, density and saved filters per staff member)
export * from "./qr-campaigns"; // 60 (QR campaign tracker: campaigns, /q/<code> visits and the CVs, bookings and call-backs after them)
export * from "./campus-drive-requests"; // 61 (campus drive manager: institution drive requests, sign-up links and link sign-ups)
export * from "./branches"; // 62 (branches: office locations and the branch of each staff member; imports core only)
export * from "./cv-merges"; // 63 (duplicate finder: CV merges with their undo record, and pairs marked not the same person)
export * from "./export-schedules"; // 64 (export centre: weekly scheduled exports, settings only)
export * from "./live-chats"; // 65 (live chat with the office: website chats, messages and staff availability)
export * from "./employer-quotes"; // 66 (quotations and service agreements for employers: quotes, lines, online acceptance)
export * from "./compliance"; // 67 (compliance tracker: eMigrate permissions per requirement and company compliance dates)
export * from "./worker-welfare"; // 68 (worker insurance and PDOT per CV or mobilisation, emergency cases and their timeline)
export * from "./online-interviews"; // 69 (online interviews with employers: meeting link per interview day and a time per person)
export * from "./skill-test-records"; // 70 (welding and trade test records: coupon, material, inspections and photos per skill assessment)
export * from "./staff-attendance"; // 71 (staff attendance and leave: check in and out per office day, leave requests and decisions)
export * from "./data-imports"; // 72 (import centre: Excel imports of employers and contacts (to Leads) and requirements, with undo)
export * from "./telegram-alerts"; // 73 (Telegram job alerts bot: subscribers by chat id with their trades and countries, and sent alerts)
