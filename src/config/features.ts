/**
 * Feature flags / module toggles (client-safe). Stored in `feature_flags`
 * (toggled at /admin/settings/modules); these defaults apply when no row exists.
 * Every portal and optional module must check its flag so Venkat Sai can switch
 * services on and off without a code change.
 */
export const FEATURES = {
  // Portals
  "portal.talent": { default: true, name: "People Portal", category: "Portals" },
  "portal.employer": { default: true, name: "Employer Portal", category: "Portals" },
  "portal.recruiter": { default: true, name: "Recruitment Partner Portal", category: "Portals" },
  "portal.institution": { default: true, name: "Institution & Training Portal", category: "Portals" },
  "messages.portal": { default: true, name: "Messages between our staff and workers, employers, partners and institutions (the Messages page in every portal and the Command Centre; message notifications; off = the pages and links are hidden, earlier messages are kept)", category: "Portals" },
  "portals.how_to_use": { default: true, name: "How to use guides in the People, Employer, Partner and Institution Portals (the How to use page, its menu link, the ? button in the top bar and the How to use card on each portal home; the Command Centre guide is not affected)", category: "Portals" },

  // Sign-in methods
  "auth.google": { default: true, name: "Google sign-in (requires credentials)", category: "Authentication" },
  "auth.phone_otp": { default: true, name: "Phone OTP sign-in", category: "Authentication" },
  "auth.email_otp": { default: true, name: "Email OTP sign-in", category: "Authentication" },

  // People portal services
  "talent.internships": { default: true, name: "Internships", category: "People Portal" },
  "talent.freelance": { default: true, name: "Freelance, gig and project work", category: "People Portal" },
  "talent.training": { default: true, name: "Training discovery and enrolment", category: "People Portal" },
  "talent.career_services": { default: true, name: "Career services (resume, counselling, interview prep)", category: "People Portal" },
  "talent.overseas": { default: true, name: "Overseas opportunities", category: "People Portal" },
  "talent.refer_friend": { default: true, name: "Refer a friend for workers (personal link in the People Portal and on check-in links, list of friends who applied; no rewards shown; needs Refer a friend on)", category: "People Portal" },
  "privacy.self_service": { default: true, name: "Privacy self-service extras (readable “What we hold” summary and a fuller data download, correction requests for fields people cannot edit, what we must keep before a deletion, grievance officer contact; the legal privacy requests stay on when this is off)", category: "People Portal" },
  "talent.home_next_step": { default: true, name: "People Portal home new look: your next step card, journey timeline, bookings with Add to calendar and free tools first (one most important next action from the worker's own records; steps from applied to working abroad; off = the previous home layout)", category: "People Portal" },
  "talent.job_alerts": { default: true, name: "Job alerts for workers (People Portal Job alerts page and the daily job alert email)", category: "People Portal" },
  "talent.saved_jobs": { default: true, name: "Saved jobs (People Portal Saved jobs page and the save buttons on jobs)", category: "People Portal" },
  "talent.interviews": { default: true, name: "Interviews page in the People Portal (the worker's own interview dates and places)", category: "People Portal" },
  "talent.assessments": { default: true, name: "Assessments page in the People Portal (the worker's own trade test bookings and results)", category: "People Portal" },
  "talent.certificates": { default: true, name: "Certificates page in the People Portal (the worker's own certificates and letters; needs Certificates and letters on)", category: "People Portal" },
  "talent.home_quick_actions": { default: true, name: "People Portal home: quick actions card", category: "People Portal" },
  "talent.home_checklist": { default: true, name: "People Portal home: profile checklist card", category: "People Portal" },
  "talent.home_chart": { default: true, name: "People Portal home: applications chart", category: "People Portal" },
  "talent.home_jobs": { default: true, name: "People Portal home: jobs for you list", category: "People Portal" },
  "talent.home_requirements": { default: true, name: "People Portal home: requirement posters for the worker's trade (needs Requirement posters on)", category: "People Portal" },
  "talent.home_tools": { default: true, name: "People Portal home: free worker tools card (each tool still follows its own switch)", category: "People Portal" },
  "services.resume_writing": { default: true, name: "Paid “Prepare my resume” service (/resume-service)", category: "People Portal" },
  "services.resume_online_payments": { default: false, name: "Online payment for the resume service (also needs Razorpay keys and online payments on)", category: "Commercial" },

  // Employer services
  "employer.self_serve_jobs": { default: true, name: "Employers can post jobs themselves", category: "Employer Portal" },
  "employer.candidate_search": { default: true, name: "Candidate database search", category: "Employer Portal" },
  "employer.bulk_requirements": { default: true, name: "Bulk manpower requirements", category: "Employer Portal" },
  "employer.guided_requirement": { default: true, name: "Guided Post a requirement form in steps (job and trade, workers, place, salary and benefits, contract, interview, documents, review; save as draft; off = the one-page form)", category: "Employer Portal" },
  "employer.new_look": { default: true, name: "Employer Portal new look (figure strips on the overview, requirements, talent lists and invoices; requirement pages as spec sheets; off = the previous cards and tiles)", category: "Employer Portal" },
  "employer.talent_lists": { default: true, name: "Talent lists in the Employer Portal (/employer/lists)", category: "Employer Portal" },
  "employer.pipeline": { default: true, name: "Candidate pipeline in the Employer Portal (/employer/pipeline and /agency/pipeline)", category: "Employer Portal" },
  "employer.interviews": { default: true, name: "Interviews in the Employer Portal (/employer/interviews and /agency/interviews)", category: "Employer Portal" },
  "employer.offers": { default: true, name: "Offers, placements and deployment in the Employer Portal (/employer/offers and /agency/offers)", category: "Employer Portal" },
  "employer.reports": { default: true, name: "Reports in the Employer Portal (/employer/reports)", category: "Employer Portal" },
  "employer.announcements": { default: true, name: "Company announcements in the Employer Portal (/employer/announcements)", category: "Employer Portal" },

  // Recruitment Partner Portal
  "partner.interviews": { default: true, name: "Interviews in the Partner Portal (/recruiter/interviews)", category: "Partner Portal" },
  "partner.documents": { default: true, name: "Documents in the Partner Portal (/recruiter/documents)", category: "Partner Portal" },
  "partner.performance": { default: true, name: "Performance page in the Partner Portal (/recruiter/performance)", category: "Partner Portal" },
  "partner.settlements": { default: true, name: "Settlements in the Partner Portal (/recruiter/settlements)", category: "Partner Portal" },
  "partner.announcements": { default: true, name: "Agency announcements in the Partner Portal (/recruiter/announcements)", category: "Partner Portal" },

  // Institution Portal
  "institution.assessments": { default: true, name: "Assessments in the Institution Portal (/institution/assessments)", category: "Institution Portal" },
  "institution.certificates": { default: true, name: "Certificates in the Institution Portal (/institution/certificates)", category: "Institution Portal" },
  "institution.placements": { default: true, name: "Placements in the Institution Portal (/institution/placements)", category: "Institution Portal" },
  "institution.reports": { default: true, name: "Reports in the Institution Portal (/institution/reports)", category: "Institution Portal" },
  "institution.announcements": { default: true, name: "Institution announcements in the Institution Portal (/institution/announcements)", category: "Institution Portal" },

  // Commercial
  "commercial.subscriptions": { default: true, name: "Plans and subscriptions", category: "Commercial" },
  "commercial.online_payments": { default: false, name: "Online card/UPI payments (requires gateway keys)", category: "Commercial" },
  "commercial.requirement_costs": { default: true, name: "Costs and profit per requirement (costs on requirement pages, profit report)", category: "Commercial" },

  // Notifications
  "notifications.email": { default: true, name: "Email notifications", category: "Notifications" },
  "notifications.sms": { default: false, name: "SMS notifications (requires provider)", category: "Notifications" },
  "notifications.whatsapp": { default: false, name: "WhatsApp notifications (requires approval + provider)", category: "Notifications" },
  "notifications.interview_reminders": { default: true, name: "Interview reminders to candidates before their interview (background task every 15 minutes)", category: "Notifications" },

  // Analytics
  "analytics.first_party": { default: true, name: "First-party analytics (consent-based)", category: "Analytics" },
  "analytics.heatmaps": { default: true, name: "Click and scroll heatmaps (consent-based)", category: "Analytics" },
  "analytics.clarity": { default: false, name: "Microsoft Clarity session insights (explicit consent)", category: "Analytics" },
  "analytics.ga4": { default: false, name: "Google Analytics 4 (consent mode)", category: "Analytics" },

  // Public website
  "site.requirements": { default: true, name: "Requirement posters (homepage band, /requirements pages)", category: "Website" },
  "site.hero_slideshow": { default: true, name: "Homepage hero slideshow of the latest posters", category: "Website" },
  "site.quick_apply": { default: true, name: "Quick apply and Send your CV (/send-cv)", category: "Website" },
  "site.cv_status": { default: true, name: "CV status page (/status)", category: "Website" },
  "site.bookings": { default: true, name: "Trade test and training seat booking (/book)", category: "Website" },
  "site.referrals": { default: true, name: "Refer a friend (/refer)", category: "Website" },
  "site.worker_reviews": { default: true, name: "Worker reviews (homepage section and review links)", category: "Website" },
  "site.worker_stories": { default: true, name: "Worker stories (placed workers share their own story from the People Portal and check-in links; staff approve; /stories, trade and country pages)", category: "Website" },
  "site.internships": { default: true, name: "Public internships page and online applications (/internships)", category: "Website" },
  "site.careers": { default: true, name: "Careers page (/careers)", category: "Website" },
  "site.landing_pages": { default: true, name: "Jobs abroad, trade and Visakhapatnam landing pages", category: "Website" },
  "site.before_you_fly": { default: true, name: "Before you fly checklist for workers (/before-you-fly)", category: "Website" },
  "site.arabic_phrasebook": { default: true, name: "Arabic phrasebook for workers (/arabic-for-work)", category: "Website" },
  "site.practice_tests": { default: true, name: "Free practice tests for trades (/practice-tests)", category: "Website" },
  "site.practice_tests_languages": { default: true, name: "Practice tests in Hindi and Telugu (checked translations only)", category: "Website" },
  "site.prep_guide": { default: true, name: "Interview and trade test guide for workers (/prepare)", category: "Website" },
  "site.prep_guide_languages": { default: true, name: "Interview and trade test guide in Hindi and Telugu (checked translations only)", category: "Website" },
  "site.job_widget": { default: true, name: "Job openings widget for partner websites (/embed/openings)", category: "Website" },
  "site.certificate_check": { default: true, name: "Public certificate and letter check (/verify-certificate)", category: "Website" },
  "site.staff_check": { default: true, name: "Verify our staff and report a fake job or agent (/verify-staff)", category: "Website" },
  "site.offer_check": { default: true, name: "Offer letter checker and take-home converter for workers (/check-my-offer)", category: "Website" },
  "site.callbacks": { default: true, name: "Request a call back (public form in English, Hindi and Telugu, linked from the contact, job and requirement pages and the footer; staff Call-backs queue with logged number reveal and call outcomes)", category: "Website" },
  "site.worker_tools": { default: true, name: "Worker tools page (/tools: every free tool for workers on one page; each card follows its own switch; header and footer link)", category: "Website" },
  "site.ecr_checker": { default: true, name: "Do I need emigration clearance (ECR)? checker for workers (/tools/emigration-clearance; official eMigrate and MEA sources only; nothing stored)", category: "Website" },
  "site.currency_converter": { default: true, name: "Gulf currency to rupees converter (/tools/currency-converter; uses the offer checker exchange rates and is hidden while none are set; nothing stored)", category: "Website" },
  "site.booking_calendar": { default: true, name: "Add to calendar files for bookings in English, Hindi and Telugu (booking confirmation, entry pass and People Portal home; venue time, address and a link to the interview guide; off = the English file on the confirmation only)", category: "Website" },
  "site.new_look": { default: true, name: "Public website new look (steel-grey bands, numbered homepage sections, ruled headings, dark call-to-action blocks, spec-sheet trade rows; off = the previous look)", category: "Website" },
  "site.whatsapp_button": { default: true, name: "Floating WhatsApp button", category: "Website" },
  "site.install_app": { default: true, name: "Install-the-app button", category: "Website" },
  "site.google_review_prompts": { default: true, name: "Ask for Google reviews (after every worker review and on the certificates page; needs the review link)", category: "Website" },
  "site.push_alerts": { default: true, name: "Browser push alerts for new requirements", category: "Website" },
  "site.job_board": { default: true, name: "Public job listings (/jobs and each job page; off = the header link and homepage jobs are hidden, applying in the People Portal stays)", category: "Website" },
  "site.employer_request": { default: true, name: "Request workers form for employers (/employers/request and its buttons on the website)", category: "Website" },
  "site.employers_page": { default: true, name: "For employers pages (/employers and each employer service page)", category: "Website" },
  "site.candidates_page": { default: true, name: "For candidates page (/candidates)", category: "Website" },
  "site.partners_page": { default: true, name: "For recruitment partners page (/partners)", category: "Website" },
  "site.agencies_page": { default: true, name: "For travel agencies page (/agencies)", category: "Website" },
  "site.institutions_page": { default: true, name: "For institutions page (/institutions)", category: "Website" },
  "site.contact_form": { default: true, name: "Enquiry form on the contact page (the address, phone numbers and map always stay)", category: "Website" },
  "site.support_form": { default: true, name: "Public help and support form (/support)", category: "Website" },
  "site.search": { default: true, name: "Website search (/search)", category: "Website" },
  "site.share_target": { default: true, name: "Share to Venkat Sai from a phone (/share: send a CV or a job requirement from the phone's share menu)", category: "Website" },
  "site.public_metrics": { default: true, name: "Public figures (homepage credibility figures from approved public statistics only)", category: "Website" },
  "site.announcements": { default: true, name: "Website announcements (the bar at the top of every page and the homepage banners)", category: "Website" },
  "site.home_path_finder": { default: true, name: "Homepage: Who are you? section", category: "Website" },
  "site.home_manpower": { default: true, name: "Homepage: manpower supply section", category: "Website" },
  "site.home_training": { default: true, name: "Homepage: training and trade test section", category: "Website" },
  "site.home_destinations": { default: true, name: "Homepage: destination country rails", category: "Website" },

  // Recruitment operations
  "ops.interview_days": { default: true, name: "Employer interview days (booking, results, selection letters)", category: "Recruitment" },
  "ops.interview_packs": { default: true, name: "Candidate pack PDF for interview and test days (all booked candidates in one file)", category: "Recruitment" },
  "ops.interview_scores": { default: true, name: "Employer interviewer score sheets for interview days (private link or Employer Portal: 1 to 5 scores, Selected / Hold / Not selected, printable sheets; staff apply results; needs interview days on)", category: "Recruitment" },
  "ops.qr_checkin": { default: true, name: "Entry passes with a QR code and QR check-in (trade tests, training seats, interview days)", category: "Recruitment" },
  "ops.day_badges": { default: true, name: "Day badges for trade tests, training seats and interview days (A4 sheet or one card per person with photo or initials, trade, booking code, date, place and a QR code for staff check-in; printing is logged)", category: "Recruitment" },
  "ops.today_board": { default: true, name: "Today board on the Command Centre home (my tasks, today's interviews, tests and training, token queue, call-backs, help requests, problems, documents to review and stuck medical or visa steps; each block follows its own switch)", category: "Recruitment" },
  "ops.walkin_queue": { default: true, name: "Token queue for interview and trade test days (desk tokens, call next, waiting-room TV display with numbers only, end-of-day counts)", category: "Recruitment" },
  "ops.walkin_queue_self_service": { default: true, name: "Tokens by scanning a QR code at the door (phone page in English, Hindi and Telugu; needs the token queue on)", category: "Recruitment" },
  "ops.skill_videos": { default: true, name: "Skill videos (links from workers and staff, shared with employers after review)", category: "Recruitment" },
  "ops.employer_feedback": { default: true, name: "Employer feedback on placed workers (verified work history)", category: "Recruitment" },
  "ops.employer_shortlists": { default: true, name: "Shortlist links for employers (private page with candidates, CV packs and Interview / Maybe / Not suitable answers)", category: "Recruitment" },
  "ops.employer_watch": { default: true, name: "Employer watch list (warnings, and do-not-send blocks for your team)", category: "Recruitment" },
  "ops.employer_scorecard": { default: true, name: "Employer scorecards (one internal page per employer from our own records, with a Good, Watch or Concern signal)", category: "Recruitment" },
  "ops.partner_trust": { default: true, name: "Sourcing partner trust (partners on the Verify our staff check, reports of partners asking for money, code of conduct before submitting candidates, candidates and complaints per partner)", category: "Recruitment" },
  "ops.worker_checkins": { default: true, name: "Safety check-ins after travel (days set in Settings, Recruitment)", category: "Recruitment" },
  "ops.help_requests": { default: true, name: "Urgent help button for workers abroad (check-in links and People Portal)", category: "Recruitment" },
  "ops.family_contacts": { default: true, name: "Family contacts for workers abroad: safe check-in messages and the private family page (needs safety check-ins on)", category: "Recruitment" },
  "ops.contract_checks": { default: true, name: "Contract check after arrival (check-ins ask if the job and pay match the contract; needs safety check-ins on)", category: "Recruitment" },
  "ops.returning_workers": { default: true, name: "Returning workers (workers back from abroad ask for a new job; staff list with their history; first in CV matching; contract-end reminders)", category: "Recruitment" },
  "ops.salary_checks": { default: true, name: "Monthly salary check for workers abroad (asks each month whether last month’s salary came in full and on time; needs safety check-ins on)", category: "Recruitment" },
  "ops.medical_visa_tracker": { default: true, name: "Medical and visa tracker for selected workers (medical, visa, stamping, emigration clearance and ticket per CV; one staff board with stuck-step warnings; workers see their current step in the People Portal)", category: "Recruitment" },
  "ops.travel_documents": { default: true, name: "Travel documents checklist for selected workers (People Portal page and home card; travel file summary on CV pages)", category: "Recruitment" },
  "ops.document_requests": { default: true, name: "Document request links (ask a worker for specific documents with one private link in English, Hindi or Telugu; upload on a phone without an account; staff accept or ask again; reminders)", category: "Recruitment" },
  "ops.whatsapp_batches": { default: true, name: "WhatsApp templates and send to many (a queue of prefilled WhatsApp chats for staff; nothing is sent automatically)", category: "Recruitment" },
  "ops.office_calendar": { default: true, name: "Office calendar for staff (interviews, test and training days, travel, requirement dates, contract ends, passport expiries, help requests, follow-ups and events in one calendar)", category: "Recruitment" },
  "ops.office_calendar_feed": { default: true, name: "Private calendar links for staff (add the office calendar to Google Calendar, Outlook or an iPhone; codes only, never names; needs the office calendar on)", category: "Recruitment" },
  "ops.staff_tasks": { default: true, name: "Staff tasks and follow-ups (task cards with one-click follow-ups on CV, employer, requirement, booking and help request pages; snooze; repeating tasks)", category: "Recruitment" },
  "ops.staff_tasks_summary": { default: true, name: "Morning task summary for staff (one in-app and email message a day with the number of tasks due today and overdue, never task titles; needs staff tasks on)", category: "Recruitment" },
  "ops.cv_matching": { default: true, name: "CV matching for requirements", category: "Recruitment" },
  "ops.employer_papers": { default: true, name: "Employer papers on requirements (demand letter, power of attorney, contract, expiry alerts)", category: "Recruitment" },
  "ops.cv_import": { default: true, name: "Excel CV import", category: "Recruitment" },
  "ops.worker_invoices": { default: true, name: "Per-worker invoices to employers", category: "Recruitment" },
  "ops.staff_reminders": { default: true, name: "Reminders to staff about due tasks and lead follow-ups (background task every 30 minutes)", category: "Recruitment" },
  "ops.document_expiry_alerts": { default: true, name: "Passport and document expiry alerts (daily staff digest and reminders to the workers)", category: "Recruitment" },

  // Command Centre
  "admin.owner_overview": { default: true, name: "Owner overview page (/admin/overview)", category: "Command Centre" },
  "admin.home_setup_checklist": { default: true, name: "Command Centre home: Set up your Command Centre checklist", category: "Command Centre" },
  "admin.home_attention": { default: true, name: "Command Centre home: Needs your attention figures (each figure also follows its own feature's switch)", category: "Command Centre" },
  "admin.home_glance": { default: true, name: "Command Centre home: Business at a glance figures", category: "Command Centre" },
  "admin.home_charts": { default: true, name: "Command Centre home: charts (new CVs per day and CVs by trade)", category: "Command Centre" },
  "admin.home_lists": { default: true, name: "Command Centre home: lists (live requirement posters, next test and training dates, latest activity)", category: "Command Centre" },
  "admin.home_shortcuts": { default: true, name: "Command Centre home: quick actions and All shortcuts buttons", category: "Command Centre" },

  // Reports
  "reports.owner_weekly": { default: true, name: "Weekly owner report (week or month compared with the one before, from our own records only; print and PDF; optional Monday email chosen on the report's email page)", category: "Reports" },

  "reports.staff_performance": { default: true, name: "Staff performance (per person counts for a week or month compared with the one before, from our own records only; managers with the team view only)", category: "Reports" },

  // Training and certificates
  "documents.enabled": { default: true, name: "Certificates and letters (whole module)", category: "Certificates and training" },
  "documents.auto_create": { default: true, name: "Make certificates and letters automatically (they still wait for approval)", category: "Certificates and training" },
  "documents.candidate_requests": { default: true, name: "People can ask for a certificate or letter from their account", category: "Certificates and training" },
  "documents.experience_certificates": { default: true, name: "Workshop workers and experience certificates", category: "Certificates and training" },
  "documents.selection_letters": { default: true, name: "Selection letters for people selected at interview days", category: "Certificates and training" },
  "documents.bulk_print": { default: true, name: "Bulk printing (approved certificates in one PDF, ID cards 10 per A4)", category: "Certificates and training" },
  "documents.trade_test_certificates": { default: true, name: "Trade test certificates and wallet ID cards", category: "Certificates and training" },
  "training.intern_tasks": { default: true, name: "Weekly tasks for interns (private task pages)", category: "Certificates and training" },
  "training.online_tests": { default: true, name: "Online multiple-choice tests for courses", category: "Certificates and training" },
  "training.batch_attendance": { default: true, name: "Training batches: timetable, daily attendance, final trade test for the whole batch, attendance sheet PDF and certificates of attendance (People Portal shows trainees their timetable and attendance)", category: "Certificates and training" },
  "training.batch_reminders": { default: true, name: "Reminders to enrolled people about upcoming training batches and assessments (daily background task)", category: "Certificates and training" },

  // Payments
  "payments.upi": { default: true, name: "UPI QR payments (needs your UPI ID on the UPI payments page)", category: "Commercial" },

  // Search engines
  "seo.indexnow": { default: true, name: "Tell Bing and other search engines about new pages at once (IndexNow)", category: "Search engines" },

  // Post everywhere (src/modules/social; Command Centre, Post everywhere). Channels stay "not connected" until the owner connects them.
  "social.posting": { default: true, name: "Post everywhere (social accounts, posting queue and the Posted to log; off = nothing is posted and the pages are hidden)", category: "Post everywhere" },
  "social.facebook": { default: true, name: "Post to our Facebook Page (photo post with the apply link; needs the Page connected)", category: "Post everywhere" },
  "social.instagram": { default: true, name: "Post to our Instagram professional account (feed post; at most 50 posts in 24 hours; needs Instagram connected)", category: "Post everywhere" },
  "social.instagram_story": { default: true, name: "Also post an Instagram story with each Instagram feed post", category: "Post everywhere" },
  "social.telegram": { default: true, name: "Post to our Telegram channel (needs the bot connected)", category: "Post everywhere" },
  "social.google_indexing": { default: true, name: "Tell Google about new and removed job pages (Google Indexing API; job pages only; needs the service account connected)", category: "Post everywhere" },
  "social.failure_alerts": { default: true, name: "Tell staff when a post fails after every retry (in-app)", category: "Post everywhere" },
  "social.publish_ticks": { default: true, name: "Also post to ticks on publishing screens and the Posted to card on each item's page", category: "Post everywhere" },
  "social.post_requirements": { default: true, name: "Post new requirement posters (also from Share from phone and approvals)", category: "Post everywhere" },
  "social.post_news": { default: true, name: "Post new news and blog posts", category: "Post everywhere" },
  "social.post_events": { default: true, name: "Post new events, hiring drives and job fairs", category: "Post everywhere" },
  "social.post_notices": { default: true, name: "Post new public notices (announcements for the public website; never partner requests)", category: "Post everywhere" },
  "social.post_stories": { default: true, name: "Post approved worker stories (trade, country and link only; never the name, words or photo)", category: "Post everywhere" },
  "social.post_training": { default: true, name: "Post training batches when enrolment opens", category: "Post everywhere" },
  "social.post_jobs": { default: true, name: "Tell Google when a job on /jobs is published or closed (Google only)", category: "Post everywhere" },
  "social.share_kit": { default: true, name: "Share kit for job sites without an API (poster sizes and ready text for Naukri, Indeed, Apna, LinkedIn, WhatsApp and more)", category: "Post everywhere" },
  "social.share_kit_links": { default: true, name: "Share kit tracking links (/go/ links count visits and CVs per site; numbers only)", category: "Post everywhere" },

  // Content
  "content.blog": { default: true, name: "Blog and industry insights", category: "Content" },
  "content.events": { default: true, name: "Events, hiring drives and job fairs", category: "Content" },
  "content.gallery": { default: true, name: "Gallery and videos", category: "Content" },
  "content.services": { default: true, name: "Services pages (/services and the homepage services section)", category: "Content" },
  "content.industries": { default: true, name: "Industries pages (/industries and the homepage industries section)", category: "Content" },
  "content.destinations": { default: true, name: "Global reach pages (/global-reach and the homepage global reach section)", category: "Content" },
  "content.news": { default: true, name: "News pages (/news and the homepage latest news section)", category: "Content" },
  "content.success_stories": { default: true, name: "Success stories pages (/success-stories and the homepage success stories section)", category: "Content" },
  "content.faqs": { default: true, name: "Questions and answers (/faqs and the homepage questions section)", category: "Content" },

  // Wave B: admin power tools.
  // p1 Website text (src/modules/public-text; Website, Website text).
  "site.text_overrides": { default: true, name: "Website text editing (replace headings, intros and buttons of public pages in English, Hindi and Telugu; revert to the original text; history; off = the original text everywhere and the page is hidden)", category: "Website" },
  "site.text_overrides_heroes": { default: true, name: "Edit the heading and intro at the top of every public page (needs Website text editing on)", category: "Website" },
  "site.text_preview": { default: true, name: "Preview text drafts on the real pages before publishing them (staff only; needs Website text editing on)", category: "Website" },
  // p2 Website look (src/modules/site-look; Website, Website look).
  "site.look_controls": { default: true, name: "Website look page (colour preset, uploaded logo and homepage section order; off = the standard colours, the standard logo, the standard homepage order and the page is hidden)", category: "Website" },
  "site.theme_presets": { default: true, name: "Colour preset for the public website (accessible colour sets only; off = the standard colours)", category: "Website" },
  "site.custom_logo": { default: true, name: "Uploaded logo in the website header and footer (off = the standard logo)", category: "Website" },
  "site.home_layout": { default: true, name: "Homepage section order and visibility for every homepage section (off = the standard order)", category: "Website" },
  // p3 Custom fields for forms (src/modules/form-fields; Administration, Form fields).
  "forms.custom_fields": { default: true, name: "Extra questions on forms (staff add text, number, choice, date or yes/no fields to the CV, requirement and call-back forms; off = the standard forms and the page is hidden; earlier answers are kept)", category: "Website" },
  "forms.custom_fields_cv": { default: true, name: "Extra questions on the Send your CV form", category: "Website" },
  "forms.custom_fields_requirement": { default: true, name: "Extra questions on the public Request workers form", category: "Website" },
  "forms.custom_fields_callback": { default: true, name: "Extra questions on the Request a call back form", category: "Website" },
  "forms.custom_fields_export": { default: true, name: "Answers to extra questions in Excel downloads", category: "Website" },
  // p4 Scheduled tasks (src/modules/background-tasks; System, Scheduled tasks).
  "system.task_panel": { default: true, name: "Scheduled tasks page (every background task with its last and next run, pause and resume, Run now; off = the page is hidden and paused tasks run again)", category: "Command Centre" },
  "system.task_history": { default: true, name: "Run history of scheduled tasks (when each run started, how long it took, the result; off = nothing new is recorded)", category: "Command Centre" },
  // p5 Notification controls (src/modules/notifications rules, src/modules/push staff alerts).
  "notifications.event_rules": { default: true, name: "Notification rules per event (each channel on or off, which staff roles get staff alerts; off = the standard channels and recipients)", category: "Notifications" },
  "notifications.quiet_hours": { default: true, name: "Quiet hours (SMS, WhatsApp and phone push of non-urgent messages wait until the morning; off = sent at any time)", category: "Notifications" },
  "notifications.staff_push": { default: true, name: "Phone alerts for staff (each staff member turns on push alerts on their own phone and picks events: new CV, call-back, help request, requirement from the website, document uploaded; needs the push keys)", category: "Notifications" },
  // p6 Share documents to Post requirement (src/app/(public)/share).
  "site.share_documents_staff": { default: true, name: "Staff who share a PDF or Word file (a demand letter) from WhatsApp or Files go straight to Post requirement with the file kept for staff (off = documents go to the visitor choice page)", category: "Website" },

  // Wave 9: worker guides and branding.
  // m1 English for work (src/modules/work-english; /tools/english-for-work).
  "site.work_english": { default: true, name: "English for work for workers (/tools/english-for-work: trade English words and phrases with Hindi and Telugu meanings, printable; nothing stored)", category: "Website" },
  "site.work_english_flashcards": { default: true, name: "English for work: flashcard practice in the browser (nothing stored; off = the word lists and print only)", category: "Website" },
  // m2 Gulf country guides (src/modules/country-guides; a section of /jobs-abroad/<country>).
  "site.country_guides": { default: true, name: "Practical guide on each Gulf country page (weekend days, currency, heat safety, Indian embassy and consulate, MADAD and eMigrate; official sources only)", category: "Website" },
  "site.country_guides_languages": { default: true, name: "Practical country guides in Hindi and Telugu (off = English only, no language switch)", category: "Website" },
  // m3 Small tools (src/modules/time-converter, src/modules/office-hours).
  "site.time_converter": { default: true, name: "India and Gulf time converter for workers and families (/tools/time-converter: the time in India and each Gulf country, and good times to call family; nothing stored)", category: "Website" },
  "site.office_hours": { default: true, name: "Office hours and holidays set by the owner (weekly hours, closed days and special hours on the contact page; off = the contact page shows the business hours text from Content as before and the admin page is hidden)", category: "Website" },
  "site.open_now": { default: true, name: "Open now or Closed now on the contact page (from the office hours and holidays, office time zone; off = no badge)", category: "Website" },
  // m4 Trade icon set (src/components/brand/trade-icons).
  "site.trade_icons": { default: true, name: "Our own trade icons on the trade pages (/trade-jobs cards and the heading of each trade and country-trade page; off = the previous general icons)", category: "Website" },
  "site.trade_icons_home": { default: true, name: "Trade icons in the homepage trade rows (off = the hard hat icon on every trade)", category: "Website" },
  // m5 Branded emails and PDFs (src/modules/branding, src/server/pdf/letterhead.ts).
  "brand.look": { default: true, name: "Letterhead and email look (/admin/settings/branding; off = every PDF and email looks as before and the page is hidden)", category: "Command Centre" },
  "brand.letterhead_documents": { default: true, name: "One letterhead on certificates and letters (off = their previous header)", category: "Certificates and training" },
  "brand.letterhead_packs": { default: true, name: "One letterhead on test and training day packs and employer shortlist PDFs (off = their previous header)", category: "Recruitment" },
  "brand.letterhead_reports": { default: true, name: "One letterhead on the weekly owner report PDF and training attendance sheets (off = their previous header)", category: "Reports" },
  "brand.email_refresh": { default: true, name: "Refreshed notification email template (logo, office contact line, footer line; off = the previous email layout)", category: "Notifications" },

  // Wave 10: notices, pipeline board, expense book, worker money and photo tools, how it works.
  // n1 Notice board (src/modules/notices; extends announcements).
  "notices.board": { default: true, name: "Notice board: notice types (office closed, new drive, deadline) and Hindi and Telugu wording on announcements (off = announcements as before, English only)", category: "Website" },
  "site.notice_languages": { default: true, name: "Website announcement bar and homepage banners in the visitor's language (Hindi or Telugu wording typed by staff; off = English)", category: "Website" },
  "talent.notices": { default: true, name: "Notices on the People Portal home (announcements for the People Portal, in the worker's language)", category: "People Portal" },
  "partner.notices": { default: true, name: "Notices on the Partner Portal home (announcements for recruitment partners)", category: "Partner Portal" },
  // n2 Candidate pipeline board per requirement (src/modules/requirement-pipeline).
  "ops.requirement_pipeline": { default: true, name: "Candidate pipeline board per requirement (/admin/requirements/<id>/pipeline: shortlisted, interviewed, selected, medical, visa, travelled; from shortlists, interview days, CVs and applications)", category: "Recruitment" },
  "ops.requirement_pipeline_moves": { default: true, name: "Move people on the requirement pipeline board with the existing CV, interview result and application actions (off = view only)", category: "Recruitment" },
  // n3 Office expense book (src/modules/office-expenses).
  "commercial.office_expenses": { default: true, name: "Office expense book and petty cash (/admin/commercial/expenses: office running costs by category and currency, monthly totals per currency; owner only)", category: "Commercial" },
  "commercial.office_expenses_receipts": { default: true, name: "Receipts in the office expense book (photo or PDF of the bill; off = no new uploads, earlier receipts stay)", category: "Commercial" },
  "commercial.office_expenses_export": { default: true, name: "Excel download of the office expense book", category: "Commercial" },
  // n4 Worker money and photo tools (src/modules/worker-money).
  "site.savings_planner": { default: true, name: "Savings planner for workers (/tools/savings-planner: salary in a Gulf currency, monthly costs and a savings goal; rupee figures use the office exchange rates; nothing stored)", category: "Website" },
  "site.photo_checker": { default: true, name: "Passport photo checker for workers (/tools/photo-checker: size, dimensions and file size checked in the browser; nothing uploaded or stored)", category: "Website" },
  "site.photo_checker_scans": { default: true, name: "Photo checker: document scan check (passport pages, certificates; off = passport photo only)", category: "Website" },
  // n5 How it works visual journey (src/modules/how-it-works).
  "site.how_it_works": { default: true, name: "How it works page for workers (/how-it-works: apply, trade test, interview, medical, visa, travel, support abroad)", category: "Website" },
  "site.how_it_works_home": { default: true, name: "Homepage: the seven-step journey timeline in the workers section (off = the previous five-step section)", category: "Website" },
  "talent.how_it_works": { default: true, name: "People Portal home: the seven-step journey card for workers who have not sent a CV or applied yet", category: "People Portal" },
  // Wave 11: compare offers, worker questions, job cards, accessibility bar, Command Centre tables.
  // o1 Compare two job offers (src/modules/offer-compare; reuses the offer checker rules and rates).
  "site.compare_offers": { default: true, name: "Compare two job offers side by side (/tools/compare-offers: pay, allowances, own costs, hours, contract and benefits of two offers; worked out in the browser, nothing stored)", category: "Website" },
  "site.compare_offers_rupees": { default: true, name: "Compare two job offers: approximate rupee figure for each offer at the office exchange rates (off = amounts in each offer's own currency only)", category: "Website" },
  "talent.compare_saved_jobs": { default: true, name: "People Portal: compare two saved jobs side by side (/talent/saved/compare)", category: "People Portal" },
  // o2 Moderated worker questions (src/modules/worker-questions; extends the FAQs).
  "ops.worker_questions": { default: true, name: "Worker questions: workers ask, staff answer (/admin/questions; off = asking, the queue and the public page are hidden; saved questions are kept)", category: "Content" },
  "talent.worker_questions": { default: true, name: "People Portal: Ask a question page (/talent/questions: ask a general question and read the office's answers)", category: "People Portal" },
  "site.worker_questions": { default: true, name: "Questions from workers on the website (/faqs/workers by topic in English, Hindi and Telugu, and its link on /faqs; only answers staff approved)", category: "Website" },
  "ops.worker_questions_alerts": { default: true, name: "Tell staff when a worker asks a question (in-app; topic only, never the question or the name)", category: "Notifications" },
  // o3 Social media job cards (src/modules/job-cards; extends requirement posters and the share kit).
  "social.job_cards": { default: true, name: "Job cards for social media (/admin/requirements/posters/<id>/cards: a designed picture of a published requirement poster to download or share)", category: "Post everywhere" },
  "social.job_cards_story": { default: true, name: "Job cards in story size (1080 x 1920 for WhatsApp status and Instagram stories; off = square only)", category: "Post everywhere" },
  "social.job_cards_qr": { default: true, name: "QR code on job cards (opens the requirement page or the share kit link of the chosen site; off = the web address only)", category: "Post everywhere" },
  // o4 Accessibility bar (src/modules/accessibility; remembered per device in a preference cookie).
  "a11y.bar": { default: true, name: "Accessibility bar (larger text, high contrast and simple reading mode, remembered on the device; off = no bar and the standard look everywhere)", category: "Website" },
  "site.a11y_bar": { default: true, name: "Accessibility bar on the public website", category: "Website" },
  "talent.a11y_bar": { default: true, name: "Accessibility bar in the People Portal", category: "People Portal" },
  "a11y.text_size": { default: true, name: "Accessibility bar: larger text choice", category: "Website" },
  "a11y.high_contrast": { default: true, name: "Accessibility bar: high contrast choice", category: "Website" },
  "a11y.simple_reading": { default: true, name: "Accessibility bar: simple reading mode (no moving or decorative parts, wider line spacing, underlined links)", category: "Website" },
  // o5 Command Centre tables refresh (src/components/shared/data-table, src/modules/table-views).
  "admin.table_tools": { default: true, name: "Command Centre tables: table tools on the main lists (CV submissions, candidates, requirements, jobs, leads; off = the tables exactly as before)", category: "Command Centre" },
  "admin.table_sticky_headers": { default: true, name: "Command Centre tables: column headings stay in view while scrolling", category: "Command Centre" },
  "admin.table_columns": { default: true, name: "Command Centre tables: choose which columns to show (remembered per staff member)", category: "Command Centre" },
  "admin.table_density": { default: true, name: "Command Centre tables: comfortable or compact rows (remembered per staff member)", category: "Command Centre" },
  "admin.table_saved_filters": { default: true, name: "Command Centre tables: saved filters (name and reuse a set of filters; per staff member)", category: "Command Centre" },
  // Wave 12: QR campaigns, install as app and offline tools, print centre, campus drives, Partner Portal new look.
  // q1 QR campaign tracker (src/modules/qr-campaigns; extends the share kit's visit counting pattern).
  "ops.qr_campaigns": { default: true, name: "QR campaign tracker (/admin/campaigns: village posters, newspaper ads, ITI visits and other campaigns with a QR code and short link each; visits, CVs, bookings and call-backs per campaign)", category: "Recruitment" },
  "ops.qr_campaigns_links": { default: true, name: "QR campaign short links (/q/<code>: counts a visit and opens the campaign's page; off = the links show page not found)", category: "Recruitment" },
  "ops.qr_campaigns_results": { default: true, name: "QR campaigns: count the CVs, bookings and call-backs that came after a campaign link (a cookie with the campaign code only; off = nothing is remembered or counted)", category: "Recruitment" },
  "ops.qr_campaigns_poster": { default: true, name: "QR campaigns: printable QR poster and stickers (A4 with the QR code, the short link and the no-fee line)", category: "Recruitment" },
  // q2 Install as app and offline worker tools (src/modules/pwa; extends the install button, manifest and service worker).
  "site.offline_tools": { default: true, name: "Offline worker tools (save free tools on the phone to open without internet; /offline; off = nothing is saved and saved copies are removed)", category: "Website" },
  "site.offline_practice_tests": { default: true, name: "Offline worker tools: practice tests", category: "Website" },
  "site.offline_prep_guide": { default: true, name: "Offline worker tools: interview and trade test guide", category: "Website" },
  "site.offline_phrasebooks": { default: true, name: "Offline worker tools: Arabic phrasebook and English for work", category: "Website" },
  "site.app_page": { default: true, name: "Get the app page for workers (/app: install steps for Android and iPhone, and what works without internet)", category: "Website" },
  "site.app_shortcuts": { default: true, name: "Installed app extras (shortcuts to Jobs, Send CV and Worker tools, a maskable icon and the short name from settings; off = the previous app manifest)", category: "Website" },
  "talent.install_app": { default: true, name: "People Portal: Install app button", category: "People Portal" },
  // q3 Print centre (src/modules/print-centre; links to the existing printable pages, each still behind its own switch).
  "admin.print_centre": { default: true, name: "Print centre (/admin/print: badges, packs, score sheets, attendance sheets, certificates, posters and reports on one page with filters)", category: "Command Centre" },
  "print.day_papers": { default: true, name: "Print centre: interview and trade test day papers (booking lists, day badges, candidate packs, score sheets)", category: "Command Centre" },
  "print.training_papers": { default: true, name: "Print centre: training papers (attendance sheets and certificates of attendance per batch)", category: "Command Centre" },
  "print.posters": { default: true, name: "Print centre: posters (requirement posters, token queue poster, Google review poster, QR campaign posters)", category: "Command Centre" },
  "print.letters": { default: true, name: "Print centre: certificates and letters (bulk print of issued documents)", category: "Command Centre" },
  "print.reports": { default: true, name: "Print centre: reports (weekly owner report PDF)", category: "Command Centre" },
  // q4 Campus drive manager (src/modules/campus-drives; extends the campus drives of the training module).
  "ops.campus_drives": { default: true, name: "Campus drive manager (/admin/campus-drives: drive requests from ITIs and colleges, scheduling, student sign-up links and results shared with the institution)", category: "Certificates and training" },
  "institution.drive_requests": { default: true, name: "Institution Portal: request a campus drive (/institution/drive-requests)", category: "Institution Portal" },
  "site.campus_drive_signup": { default: true, name: "Student sign-up for a campus drive by link (/drive/<link>: no account needed; 18 or older only)", category: "Certificates and training" },
  "ops.campus_drive_results": { default: true, name: "Share campus drive results with the institution (students who agreed only; off = the institution sees the sign-up count only)", category: "Certificates and training" },
  "ops.campus_drive_alerts": { default: true, name: "Tell staff when an institution requests a campus drive (in-app)", category: "Notifications" },
  // q5 Partner Portal new look and submission tracker (src/modules/partner-portal; extends partner trust and recruitment).
  "partner.new_look": { default: true, name: "Partner Portal new look (cleaner home, requirement and submission pages with a stage strip per candidate; off = the previous pages)", category: "Partner Portal" },
  "partner.submission_tracker": { default: true, name: "Partner Portal: submission tracker (/recruiter/tracker: each submitted candidate's stage from submitted to departed)", category: "Partner Portal" },
  "partner.conduct_reminders": { default: true, name: "Partner Portal: code of conduct reminders (the key rules on the home and submit pages, and a reminder to read the code again after the set days)", category: "Partner Portal" },
  // Wave 13: staff search, duplicate finder, export centre, live chat, branches.
  // r1 Staff search and command palette (src/modules/staff-search; each source keeps its own list permission).
  "admin.global_search": { default: true, name: "Staff search (/admin/search: find CVs, candidates, employers, requirements, test dates, tasks and Command Centre pages from one box; each result only for staff who may open it)", category: "Command Centre" },
  "admin.command_palette": { default: true, name: "Staff search: Ctrl+K search box and the search button in the Command Centre top bar (off = the search page only)", category: "Command Centre" },
  "search.cvs": { default: true, name: "Staff search: Applicants and CVs (name, reference, phone digits)", category: "Command Centre" },
  "search.candidates": { default: true, name: "Staff search: People Portal candidates (name and email)", category: "Command Centre" },
  "search.employers": { default: true, name: "Staff search: employers, partners and institutions (organisation names)", category: "Command Centre" },
  "search.requirements": { default: true, name: "Staff search: workforce requirements (reference and title)", category: "Command Centre" },
  "search.bookings": { default: true, name: "Staff search: test, training and interview dates and their bookings (reference, title, name)", category: "Command Centre" },
  "search.tasks": { default: true, name: "Staff search: staff tasks the staff member can see (title)", category: "Command Centre" },
  "search.pages": { default: true, name: "Staff search: Command Centre pages from the menu", category: "Command Centre" },
  // r2 Duplicate finder and merge (src/modules/duplicates; extends the duplicate flags of People Portal profiles).
  "ops.duplicate_finder": { default: true, name: "Duplicate finder (/admin/duplicates: CVs with the same phone number, email or passport, compared side by side)", category: "Recruitment" },
  "ops.duplicate_merge": { default: true, name: "Duplicate finder: merge two CVs into one (linked records move to the kept CV; undo within the days set in Settings; every merge in the audit log)", category: "Recruitment" },
  "ops.duplicate_cv_card": { default: true, name: "Duplicate finder: possible duplicates card on a CV's page", category: "Recruitment" },
  "ops.duplicate_profiles": { default: true, name: "Duplicate finder: People Portal profile duplicate flags compared side by side", category: "Recruitment" },
  // r3 Export centre (src/modules/exports; extends the existing Excel downloads).
  "admin.export_centre": { default: true, name: "Export centre (/admin/exports: download the main lists as Excel or CSV with the columns you choose)", category: "Command Centre" },
  "exports.columns": { default: true, name: "Export centre: choose the columns of a download (off = every column, as before)", category: "Command Centre" },
  "exports.csv": { default: true, name: "Export centre: CSV downloads (off = Excel only)", category: "Command Centre" },
  "exports.schedules": { default: true, name: "Export centre: weekly exports (chosen staff get an email and an in-app notice with a download link; the file is made when they open it, with their own permissions)", category: "Command Centre" },
  "exports.list_cv_submissions": { default: true, name: "Export centre list: Applicants and CVs", category: "Command Centre" },
  "exports.list_candidates": { default: true, name: "Export centre list: People Portal candidates", category: "Command Centre" },
  "exports.list_applications": { default: true, name: "Export centre list: pipeline applications", category: "Command Centre" },
  "exports.list_partner_submissions": { default: true, name: "Export centre list: partner submissions", category: "Command Centre" },
  "exports.list_referrals": { default: true, name: "Export centre list: referrals", category: "Command Centre" },
  "exports.list_resume_requests": { default: true, name: "Export centre list: resume requests", category: "Command Centre" },
  "exports.list_call_backs": { default: true, name: "Export centre list: call-back requests", category: "Command Centre" },
  "exports.list_requirements": { default: true, name: "Export centre list: workforce requirements", category: "Command Centre" },
  // r4 Live chat with the office (src/modules/live-chat; people only, no automatic replies).
  "site.live_chat": { default: true, name: "Chat with the office (a chat button on the website in English, Hindi and Telugu; staff answer from /admin/chat; people only, no automatic replies)", category: "Website" },
  "site.live_chat_offline_help": { default: true, name: "Chat with the office: when nobody is available, offer WhatsApp and a call back (off = the visitor can only leave a message)", category: "Website" },
  "site.live_chat_hours": { default: true, name: "Chat with the office: only during the office hours set on Office hours (outside them the button offers WhatsApp and a call back)", category: "Website" },
  "ops.live_chat_alerts": { default: true, name: "Tell staff when someone starts a chat on the website (in-app)", category: "Notifications" },
  // r5 Branches (src/modules/branches; office locations).
  "ops.branches": { default: true, name: "Branches (/admin/branches: our office locations and the branch of each staff member)", category: "Command Centre" },
  "ops.branch_records": { default: true, name: "Branches: branch on test and training dates, token queues and CVs (a branch card on each; a new date or queue gets the branch of the staff member who opens it)", category: "Command Centre" },
  "ops.branch_filters": { default: true, name: "Branches: branch filter on the bookings, token queue and Applicants and CVs lists", category: "Command Centre" },
  "site.branch_contact": { default: true, name: "Branches: list our branches on the contact page (address, phone, WhatsApp and map of each)", category: "Website" },
  "reports.branch_summary": { default: true, name: "Branches: summary per branch (/admin/branches/summary: dates, seats, tokens and CVs per branch for a period; counts only)", category: "Reports" },
  // Wave 14: quotes and agreements, compliance tracker, worker insurance and emergencies, online interviews, accounts export.
  // s1 Quotations and service agreements (src/modules/quotes; extends requirements, employer contracts and invoices).
  "commercial.quotes": { default: true, name: "Quotes for employers (/admin/commercial/quotes and a Quotes card on each requirement: fee per worker for each trade in one currency, validity, payment terms and terms text)", category: "Commercial" },
  "commercial.quote_links": { default: true, name: "Quotes: private quote link for the employer (/quote/<link>: read the quote and accept it with name, email and an emailed code, or decline it; off = the links show page not found)", category: "Commercial" },
  "commercial.quote_agreements": { default: true, name: "Quotes: make the service agreement from an accepted quote (an employer contract with the quote's fees and terms)", category: "Commercial" },
  "commercial.quote_invoices": { default: true, name: "Quotes: make the advance invoice from an accepted quote (a draft in the invoice editor; staff issue it as before)", category: "Commercial" },
  "commercial.quote_alerts": { default: true, name: "Tell staff when an employer accepts or declines a quote (in-app and email)", category: "Notifications" },
  "employer.quotes": { default: true, name: "Employer Portal: Quotes page (/employer/quotes and /agency/quotes: read and accept the office's quotes; members with billing access)", category: "Employer Portal" },
  // s2 Compliance tracker (src/modules/compliance; extends employer papers and the office calendar).
  "ops.compliance": { default: true, name: "Compliance calendar (/admin/compliance: the company's own dates such as registration renewal, GST, trade licence, insurance and bank guarantee, with the dates and links the owner sets)", category: "Command Centre" },
  "ops.compliance_reminders": { default: true, name: "Compliance calendar: daily reminders of dates coming up and overdue (in-app and email to the staff member in charge and settings staff)", category: "Notifications" },
  "ops.compliance_calendar_dates": { default: true, name: "Compliance calendar: show the compliance dates on the office calendar", category: "Command Centre" },
  "ops.emigrate_permissions": { default: true, name: "eMigrate permissions per requirement (demand reference, permission number, validity and approved workers, with workers cleared so far; card on each requirement and /admin/emigrate-permissions)", category: "Recruitment" },
  "ops.emigrate_reminders": { default: true, name: "eMigrate permissions: daily reminder of permissions whose validity ends soon (in-app and email)", category: "Notifications" },
  // s3 Worker insurance and emergencies (src/modules/worker-welfare; extends the medical and visa tracker, mobilisation and help requests).
  "ops.worker_welfare": { default: true, name: "Worker insurance and PDOT (policy number, insurer, helpline and dates for workers going abroad, PBBY for ECR passport holders; PDOT attendance for website CVs; cards on CV and mobilisation pages and /admin/welfare)", category: "Recruitment" },
  "ops.welfare_reminders": { default: true, name: "Worker insurance: daily reminder of policies ending soon (in-app and email)", category: "Notifications" },
  "talent.welfare_card": { default: true, name: "People Portal: my insurance and PDOT card on the travel page (insurer, helpline, dates and official help links)", category: "People Portal" },
  "ops.emergencies": { default: true, name: "Emergency cases for workers abroad (/admin/emergencies: hospital, legal, missing, death and repatriation, with a checklist and official contacts)", category: "Recruitment" },
  "ops.emergency_from_help": { default: true, name: "Emergency cases: open a case from a help request", category: "Recruitment" },
  "ops.emergency_alerts": { default: true, name: "Tell staff when an emergency case is opened or has no update for the hours set in Settings (in-app and email)", category: "Notifications" },
  // s4 Online interviews with employers (src/modules/online-interviews; extends interview days and score sheets).
  "ops.online_interviews": { default: true, name: "Online interviews with employers (video link, the employer's time zone and a time for each person on an interview day; /admin/online-interviews)", category: "Recruitment" },
  "ops.online_interview_reminders": { default: true, name: "Online interviews: reminders (staff in-app before the day starts, and an email to the employer with the link and the times in their time zone)", category: "Notifications" },
  "ops.online_interview_whatsapp": { default: true, name: "Online interviews: WhatsApp reminder for each person (time in India and the link when they join on their own phone)", category: "Recruitment" },
  "site.online_interview_pass": { default: true, name: "Online interviews: the worker's entry pass shows their interview time and, when they join on their own phone, the link", category: "Website" },
  "ops.online_interview_sheet": { default: true, name: "Online interviews: the employer's score sheet link shows the video link and each person's time in the employer's time zone", category: "Recruitment" },
  // s5 Accounts export for the accountant (src/modules/accounts-export; reads invoices, payments, expenses and costs).
  "commercial.accounts_export": { default: true, name: "Accounts export for the accountant (/admin/commercial/accounts-export: one month of invoices, payments and expenses as Excel, with totals per currency)", category: "Commercial" },
  "accounts.invoices": { default: true, name: "Accounts export: invoices and credit notes (tax as recorded on each invoice)", category: "Commercial" },
  "accounts.payments": { default: true, name: "Accounts export: payments received (invoice payments and confirmed UPI payments)", category: "Commercial" },
  "accounts.expenses": { default: true, name: "Accounts export: expenses (office expense book and requirement costs, each while its own switch is on)", category: "Commercial" },
  "accounts.tally_csv": { default: true, name: "Accounts export: Tally-friendly CSV (one voucher row per entry with the ledger names set in Settings)", category: "Commercial" },
  // Wave 15: free CV maker, trade test records, staff attendance and leave, import centre.
  // t1 Free CV maker for workers (src/modules/cv-maker; reuses the resume layout of the paid resume service, which stays separate).
  "site.cv_maker": { default: true, name: "Free CV maker for workers (/tools/cv-maker: a short form in English, Hindi or Telugu that makes a printable PDF CV; nothing is stored unless the worker sends it)", category: "Website" },
  "site.cv_maker_send": { default: true, name: "Free CV maker: send the CV to the office (with the worker's consent it arrives in Applicants and CVs like the Send your CV form)", category: "Website" },
  "talent.cv_maker": { default: true, name: "People Portal: free CV maker filled from the worker's profile (/talent/cv-maker: edit and download the PDF)", category: "People Portal" },
  "talent.cv_maker_profile_save": { default: true, name: "People Portal CV maker: use the made CV as the profile CV (replaces the uploaded CV after the worker confirms)", category: "People Portal" },
  "cv_maker.photo": { default: true, name: "Free CV maker: optional passport-size photo on the CV", category: "Website" },
  // t2 Welding and trade test records (src/modules/skill-test-records; extends skill assessments and the trade test certificate).
  "assessments.test_records": { default: true, name: "Trade test records (coupon number, material, thickness, filler, inspector, visual, bend and radiography results and photos on each assessment)", category: "Certificates and training" },
  "assessments.test_record_print": { default: true, name: "Trade test records: print the test record as a second page of the trade test certificate (Venkat Sai test, never an outside certification)", category: "Certificates and training" },
  "assessments.test_record_photo_print": { default: true, name: "Trade test records: print the one coupon photo chosen by staff on the test record page", category: "Certificates and training" },
  "site.test_record_check": { default: true, name: "Trade test records: the public certificate check shows the test details (process, position, material, coupon and results; never photos or notes)", category: "Website" },
  // t4 Staff attendance and leave (src/modules/staff-attendance; extends the office calendar and the Command Centre home).
  "hr.attendance": { default: true, name: "Staff attendance (/admin/attendance: check in and check out each office day, my days and, for managers, the team's day)", category: "Command Centre" },
  "hr.attendance_home_card": { default: true, name: "Staff attendance: Check in / Check out card on the Command Centre home", category: "Command Centre" },
  "hr.attendance_sheet": { default: true, name: "Staff attendance: monthly attendance and leave sheet as Excel for managers", category: "Reports" },
  "hr.leave": { default: true, name: "Staff leave (ask for leave, managers approve or decline, year totals per kind)", category: "Command Centre" },
  "hr.leave_calendar": { default: true, name: "Staff leave: show approved leave on the office calendar (name only, never the kind or reason)", category: "Command Centre" },
  "hr.leave_alerts": { default: true, name: "Staff leave: tell managers about new leave requests and the staff member about the decision (in-app and email)", category: "Notifications" },
  // t5 Import centre (src/modules/imports; the CV import stays on Applicants and CVs).
  "admin.import_centre": { default: true, name: "Import centre (/admin/imports: employers and contacts, and requirements from Excel with a preview, duplicate check and list of problems)", category: "Command Centre" },
  "imports.leads": { default: true, name: "Import centre: employers and contacts (each row becomes a lead in Leads and enquiries)", category: "Command Centre" },
  "imports.requirements": { default: true, name: "Import centre: requirements (each row becomes a requirement with source Import, for staff to review)", category: "Command Centre" },
  "imports.undo": { default: true, name: "Import centre: undo an import within the hours set in Settings (removes only the records nobody has changed since)", category: "Command Centre" },
  // Final admin control sweep of the Command Centre: parts that had no switch of their own.
  "admin.home_how_to_use": { default: true, name: "Command Centre home: How to use steps card (the full guide at /admin/help stays)", category: "Command Centre" },
  "ops.today_board_schedule": { default: true, name: "Today board: today's interviews, trade tests and training block", category: "Command Centre" },
  "ops.today_board_documents": { default: true, name: "Today board: documents to review block (document request uploads and candidate documents waiting for approval)", category: "Command Centre" },
  "ops.document_packs": { default: true, name: "CV pack and visa pack PDFs (a person's documents in one file, from Applicants and CVs and from Candidates)", category: "Recruitment" },
  // Final admin control sweep of the public website: parts that had no switch of their own.
  "site.language_picker": { default: true, name: "Language and region button in the website header (globe button: page language and region; off = no button, pages keep the language already chosen)", category: "Website" },
  "site.language_first_visit": { default: true, name: "Language and region: ask once on a visitor's first page (off = only the globe button; needs the Language and region button on)", category: "Website" },
  // Wave 16. u1 Job feed for free job sites (src/modules/job-feed; open published requirement posters and jobs only).
  "site.job_feed": { default: true, name: "Job feed for free job sites (/job-feed/feed.xml: open published requirement posters and jobs in the XML format Jooble, Careerjet, Talent.com and Adzuna read; never expired, private or draft items)", category: "Website" },
  "job_feed.list_page": { default: true, name: "Job feed: plain list page of the same open jobs (/job-feed)", category: "Website" },
  "job_feed.salary": { default: true, name: "Job feed: include the salary when it is published, always with its currency (off = no salaries in the feed)", category: "Website" },
  "job_feed.jooble": { default: true, name: "Job feed: Jooble copy of the feed (apply links tagged for Jooble)", category: "Website" },
  "job_feed.careerjet": { default: true, name: "Job feed: Careerjet copy of the feed (apply links tagged for Careerjet)", category: "Website" },
  "job_feed.talent": { default: true, name: "Job feed: Talent.com copy of the feed (apply links tagged for Talent.com)", category: "Website" },
  "job_feed.adzuna": { default: true, name: "Job feed: Adzuna copy of the feed (apply links tagged for Adzuna)", category: "Website" },
  // u2 Google Business Profile and LinkedIn Page posting (src/modules/social; same queue, ticks, log and retries).
  "social.google_business": { default: true, name: "Post to our Google Business Profile (an update with the link; needs Google's one-time API approval and the owner's login)", category: "Post everywhere" },
  "social.linkedin": { default: true, name: "Post to our LinkedIn Page (needs LinkedIn's one-time approval of the app and the owner's login)", category: "Post everywhere" },
  // u3 Telegram job alerts bot for workers (src/modules/telegram-alerts; only chats that pressed Start).
  "telegram_alerts.bot": { default: true, name: "Telegram job alerts bot for workers (workers press Start, pick trades, countries and a language; stays off until the bot token is set on its admin page)", category: "Notifications" },
  "telegram_alerts.sending": { default: true, name: "Telegram job alerts: send alerts (off = pause all sending; the bot still answers)", category: "Notifications" },
  "telegram_alerts.requirements": { default: true, name: "Telegram job alerts: new requirement posters", category: "Notifications" },
  "telegram_alerts.jobs": { default: true, name: "Telegram job alerts: new jobs on /jobs", category: "Notifications" },
  "telegram_alerts.links": { default: true, name: "Telegram job alerts: Get alerts on Telegram link on the requirements page and the People Portal job alerts page", category: "Website" },
  // u4 Care after flying (extends worker check-ins, help requests and salary checks).
  "care.after_flying": { default: true, name: "Care after flying (check-ins after arrival and at month 1, 3 and 6 instead of the two classic check-ins; needs safety check-ins on)", category: "Recruitment" },
  "care.arrival": { default: true, name: "Care after flying: arrival check-in (reached safely, accommodation OK)", category: "Recruitment" },
  "care.month_1": { default: true, name: "Care after flying: month 1 check-in", category: "Recruitment" },
  "care.month_3": { default: true, name: "Care after flying: month 3 check-in", category: "Recruitment" },
  "care.month_6": { default: true, name: "Care after flying: month 6 check-in", category: "Recruitment" },
  "care.accommodation_question": { default: true, name: "Care after flying: ask whether the accommodation is OK", category: "Recruitment" },
  "care.notify": { default: true, name: "Care after flying: tell the worker's own People Portal account when a check-in is due (in-app, email and phone push)", category: "Notifications" },
  "care.portal_card": { default: true, name: "Care after flying: check-in card on the People Portal home", category: "People Portal" },
  "care.help_task": { default: true, name: "Care after flying: I need help also makes an urgent staff task", category: "Recruitment" },
  // u5 Document scanner for workers (in the browser only; no outside service, no AI).
  "files.doc_scanner": { default: true, name: "Document scanner for workers (camera or photo: crop, straighten, brighten, then one PDF under the upload limit)", category: "Website" },
  "talent.doc_scanner": { default: true, name: "Document scanner in the People Portal (travel documents and profile papers)", category: "People Portal" },
  "site.doc_scanner": { default: true, name: "Document scanner on the private upload links (/documents/<link> and the Send your CV documents page)", category: "Website" },
  // u6 Site health watch (GitHub Actions check every 15 minutes; the workflow itself follows a repository variable).
  "system.health_route": { default: true, name: "Public health check /api/v1/health (status, version and database reachability only; off = page not found)", category: "Command Centre" },
  "system.health_card": { default: true, name: "Site health watch card on System (how the GitHub check works and a link to its run history)", category: "Command Centre" },
  // Wave 17. v1 Edit the rest of the public text (src/modules/public-text; body scopes "page:<path>" next to the heroes).
  "site.text_overrides_landing": { default: true, name: "Website text editing: the body of the For employers, For partners, For agencies and For institutions pages (sections, cards, steps and buttons; needs Website text editing on)", category: "Website" },
  "site.text_overrides_help_pages": { default: true, name: "Website text editing: the headings and intros on the Contact and FAQs pages (needs Website text editing on)", category: "Website" },
  // v2 Trade icons everywhere (src/components/brand/trade-icons and a matching tool icon set; off = the previous look).
  "site.trade_icons_cards": { default: true, name: "Trade icons on requirement poster cards and job cards (public website and People Portal; off = the previous cards)", category: "Website" },
  "site.trade_icons_english": { default: true, name: "Trade icons on the trade word groups of English for work (off = no icons, as before)", category: "Website" },
  "site.tool_icons": { default: true, name: "Our own tool icons on the worker tools page cards (off = the previous general icons)", category: "Website" },
  "partner.trade_icons": { default: true, name: "Partner Portal: trade icons on the requirement cards (new look; off = the previous cards)", category: "Partner Portal" },
  // v3 Export centre for every list (src/modules/exports; each list keeps its own permission and switches).
  "exports.list_bookings": { default: true, name: "Export centre list: test and training bookings", category: "Command Centre" },
  "exports.list_pipeline": { default: true, name: "Export centre list: requirement pipeline boards (the people on each requirement's board and their column)", category: "Command Centre" },
  "exports.list_training_batches": { default: true, name: "Export centre list: training batch enrolments", category: "Command Centre" },
  "exports.list_audit_log": { default: true, name: "Export centre list: audit trail, security events and data-access log", category: "Command Centre" },
  "exports.list_office_expenses": { default: true, name: "Export centre list: office expense book (owner only, as the book itself)", category: "Command Centre" },
  "exports.list_form_entries": { default: true, name: "Export centre list: answers to extra questions on forms", category: "Command Centre" },
  "exports.list_taxonomies": { default: true, name: "Export centre list: reference lists (countries, trades, skills, languages and the other lists in Settings)", category: "Command Centre" },
  "exports.list_analytics": { default: true, name: "Export centre list: website analytics (events, daily figures and sessions; pseudonymous)", category: "Command Centre" },
  // v4 Last switches (off = menu item hidden, pages show the switched-off notice, actions refused; data is never touched).
  "admin.training": { default: true, name: "Command Centre: Training (/admin/training: courses, batches, attendance, tests, institutions and certificates)", category: "Command Centre" },
  "admin.assessments": { default: true, name: "Command Centre: Assessment centre (/admin/assessments: trade test assessments and centres)", category: "Command Centre" },
  "admin.interviews": { default: true, name: "Command Centre: Interviews (/admin/interviews)", category: "Command Centre" },
  "admin.mobilisation": { default: true, name: "Command Centre: Mobilisation (/admin/mobilisation: documents, visa, medical, emigration clearance, travel and arrival)", category: "Command Centre" },
  "admin.partners": { default: true, name: "Command Centre: Partner assignments (/admin/partners: assignments, submissions, agreements, performance and trust)", category: "Command Centre" },
  "admin.help": { default: true, name: "Command Centre: How to use guide (/admin/help)", category: "Command Centre" },
  "admin.google_reviews": { default: true, name: "Command Centre: Google reviews page (/admin/reviews/google: review link, WhatsApp message and QR poster; the prompts on the website follow their own switch)", category: "Command Centre" },
  "talent.find_jobs": { default: true, name: "People Portal: Find jobs (/talent/jobs and its job pages)", category: "People Portal" },
  "talent.apply": { default: true, name: "People Portal: Apply for jobs (/talent/apply and the Apply buttons; applications already sent are kept)", category: "People Portal" },
  "employer.billing": { default: true, name: "Employer Portal: Billing (/employer/billing and /agency/billing)", category: "Employer Portal" },
  "partner.billing": { default: true, name: "Partner Portal: Billing (/recruiter/billing)", category: "Partner Portal" },
  "institution.billing": { default: true, name: "Institution Portal: Billing (/institution/billing)", category: "Institution Portal" },
  // v5 Privacy and office tidy (src/modules/privacy, src/modules/office-calendar).
  "privacy.download_more": { default: true, name: "Privacy self-service: the worker's own data download also holds document requests, interview scores, call-back requests and travel steps (the staff data request download always holds them)", category: "People Portal" },
  "ops.calendar_holidays": { default: true, name: "Office calendar: office closed days and special hours from Office hours (shown to every staff member)", category: "Command Centre" },
  "privacy.data_map": { default: true, name: "Privacy data map (/admin/privacy/data-map: what each feature keeps and for how long, read from the retention settings)", category: "Command Centre" },
} as const;

export type FeatureKey = keyof typeof FEATURES;
