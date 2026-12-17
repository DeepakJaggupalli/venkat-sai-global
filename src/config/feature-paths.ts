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
];

/** The feature a public link depends on, or null (always available). Query strings and #fragments are ignored. */
export function featureForPath(href: string | null | undefined): FeatureKey | null {
  if (!href || !href.startsWith("/")) return null;
  const path = href.split(/[?#]/)[0]!;
  for (const [prefix, key] of PATH_FEATURES) {
    if (prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix || path.startsWith(`${prefix}/`)) return key;
  }
  return null;
}
