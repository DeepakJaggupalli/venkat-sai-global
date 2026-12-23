/**
 * Public paths that belong to a switchable feature (client-safe). Links to these paths (header and footer links
 * from the CMS, sitemap entries, page sections) are hidden while the feature is switched off, so a switched-off
 * feature never leaves a link that leads to "page not found".
 */
import type { FeatureKey } from "./features";

const PATH_FEATURES: readonly (readonly [prefix: string, key: FeatureKey])[] = [
  ["/requirements", "site.requirements"],
  ["/send-cv", "site.quick_apply"],
  ["/status", "site.cv_status"],
  ["/book", "site.bookings"],
  ["/queue/", "ops.walkin_queue"],
  ["/queue-display/", "ops.walkin_queue"],
  ["/refer", "site.referrals"],
  ["/r/", "site.referrals"],
  ["/review/", "site.worker_reviews"],
  ["/stories", "site.worker_stories"],
  ["/internships", "site.internships"],
  ["/careers", "site.careers"],
  ["/jobs-abroad", "site.landing_pages"],
  ["/trade-jobs", "site.landing_pages"],
  ["/overseas-jobs-visakhapatnam", "site.landing_pages"],
  ["/before-you-fly", "site.before_you_fly"],
  ["/arabic-for-work", "site.arabic_phrasebook"],
  ["/practice-tests", "site.practice_tests"],
  ["/prepare", "site.prep_guide"],
  ["/embed/openings", "site.job_widget"],
  ["/feedback/", "ops.employer_feedback"],
  ["/v/", "ops.skill_videos"],
  ["/shortlist/", "ops.employer_shortlists"],
  ["/interview-scores/", "ops.interview_scores"],
  ["/verify-certificate", "site.certificate_check"],
  ["/verify-staff", "site.staff_check"],
  ["/check-my-offer", "site.offer_check"],
  ["/call-back", "site.callbacks"],
  // The two tools before /tools: each follows its own switch, not the tools page.
  ["/tools/emigration-clearance", "site.ecr_checker"],
  ["/tools/currency-converter", "site.currency_converter"],
  // Wave 9: two more worker tools, each with its own switch (before /tools).
  ["/tools/english-for-work", "site.work_english"],
  ["/tools/time-converter", "site.time_converter"],
  // Wave 10: worker money and photo tools (before /tools), and the how it works page.
  ["/tools/savings-planner", "site.savings_planner"],
  ["/tools/photo-checker", "site.photo_checker"],
  ["/how-it-works", "site.how_it_works"],
  // Wave 11: compare two job offers (before /tools) and questions from workers (before /faqs).
  ["/tools/compare-offers", "site.compare_offers"],
  ["/faqs/workers", "site.worker_questions"],
  // Wave 12: QR campaign short links, the Get the app and offline pages, campus drive sign-up links.
  ["/q/", "ops.qr_campaigns_links"],
  ["/app", "site.app_page"],
  ["/offline", "site.offline_tools"],
  ["/drive/", "site.campus_drive_signup"],
  // Wave 14: the employer's private quote link.
  ["/quote/", "commercial.quote_links"],
  // Wave 15: the free CV maker (before /tools; its PDF and send routes sit under it).
  ["/tools/cv-maker", "site.cv_maker"],
  ["/tools", "site.worker_tools"],
  ["/resume-service", "services.resume_writing"],
  ["/blog", "content.blog"],
  ["/events", "content.events"],
  ["/gallery", "content.gallery"],
  ["/videos", "content.gallery"],
  ["/pay/", "payments.upi"],
  ["/checkin/", "ops.worker_checkins"],
  ["/family/", "ops.family_contacts"],
  ["/documents/", "ops.document_requests"],
  ["/intern/", "training.intern_tasks"],
  // Wave A (admin control audit): every optional public page has its own switch.
  ["/jobs", "site.job_board"],
  ["/training", "talent.training"],
  // The request form before /employers: it follows its own switch, not the employers pages.
  ["/employers/request", "site.employer_request"],
  ["/employers", "site.employers_page"],
  ["/candidates", "site.candidates_page"],
  ["/partners", "site.partners_page"],
  ["/agencies", "site.agencies_page"],
  ["/institutions", "site.institutions_page"],
  ["/support", "site.support_form"],
  ["/search", "site.search"],
  ["/share", "site.share_target"],
  ["/services", "content.services"],
  ["/industries", "content.industries"],
  ["/global-reach", "content.destinations"],
  ["/news", "content.news"],
  ["/success-stories", "content.success_stories"],
  ["/faqs", "content.faqs"],
  // Post everywhere: share kit tracking links (/go/<site>/<poster slug>; x5).
  ["/go/", "social.share_kit_links"],
  // Wave 16: the job feed for free job sites (the XML feed first; the plain list page follows its own switch).
  ["/job-feed/feed.xml", "site.job_feed"],
  ["/job-feed", "job_feed.list_page"],
];

/** The public path prefixes a switch controls (Settings, Modules lists them under each switch). */
export function pathsForFeature(key: FeatureKey): string[] {
  return PATH_FEATURES.filter(([, k]) => k === key).map(([prefix]) => prefix);
}

/** The feature a public link depends on, or null (always available). Query strings and #fragments are ignored. */
export function featureForPath(href: string | null | undefined): FeatureKey | null {
  if (!href || !href.startsWith("/")) return null;
  const path = href.split(/[?#]/)[0]!;
  for (const [prefix, key] of PATH_FEATURES) {
    if (prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix || path.startsWith(`${prefix}/`)) return key;
  }
  return null;
}
