import "server-only";

import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

/** The workflow file in .github/workflows; its run history lives under the repository's Actions tab. */
export const SITE_HEALTH_WORKFLOW_FILE = "site-health.yml";

/** https://github.com/<owner>/<repository>, optionally with a trailing slash or ".git". */
const REPO_URL = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/;

/** The repository address in its plain form, or null when blank or not a GitHub repository address. */
export function normaliseRepoUrl(value: string): string | null {
  const match = REPO_URL.exec(value.trim());
  if (!match) return null;
  const [, owner, repo] = match;
  if (repo === "." || repo === "..") return null;
  return `https://github.com/${owner}/${repo}`;
}

export type SiteHealthInfo = {
  /** The public health route switch (system.health_route). */
  routeOn: boolean;
  /** Setting site_health.repo_url when it is a valid GitHub repository address, else null. */
  repoUrl: string | null;
  /** The workflow's run history page, or null without a repository address. */
  runsUrl: string | null;
};

export async function siteHealthInfo(): Promise<SiteHealthInfo> {
  const [routeOn, rawRepoUrl] = await Promise.all([featureOn("system.health_route"), getSetting("site_health.repo_url")]);
  const repoUrl = normaliseRepoUrl(String(rawRepoUrl ?? ""));
  return { routeOn, repoUrl, runsUrl: repoUrl ? `${repoUrl}/actions/workflows/${SITE_HEALTH_WORKFLOW_FILE}` : null };
}
