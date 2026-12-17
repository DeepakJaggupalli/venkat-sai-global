import "server-only";

import type { DbOrTx } from "@/db";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { isFeatureEnabled } from "@/modules/settings";

import { queueSocialPost } from "./queue";

/** Log titles are at most 300 characters (social_posts_title_chk). */
const TITLE_MAX = 300;

/**
 * Queue a Google Indexing notice for an employer job page on /jobs/<slug> (JobPosting page): url_updated when the job
 * goes live, url_deleted when it is closed. Runs inside the job's transaction (queueSocialPost uses a savepoint) and
 * never throws: publishing or closing a job is never blocked by Google. Does nothing while social.post_jobs (or a
 * parent: social.google_indexing, social.posting, site.job_board) is off. Imports no jobs module (no cycle).
 */
export async function queueGoogleJobNotice(job: { id: string; slug: string; title: string }, action: "url_updated" | "url_deleted", tx: DbOrTx): Promise<void> {
  try {
    if (!(await isFeatureEnabled("social.post_jobs"))) return;
    await queueSocialPost(
      {
        channel: "google",
        action,
        source: { type: "job", id: job.id },
        title: `Job: ${job.title}`.slice(0, TITLE_MAX),
        url: absoluteUrl(`/jobs/${job.slug}`),
      },
      tx,
    );
  } catch {
    logger.warn("social: google job notice not queued", { jobId: job.id, action });
  }
}
