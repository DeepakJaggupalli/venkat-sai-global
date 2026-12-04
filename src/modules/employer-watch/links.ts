/**
 * Employer watch list URLs (client-safe). `employerWatchNewHref` is the URL contract other features link with
 * (help requests, contract checks): /admin/employer-watch/new?organizationId=&cv=&source=&reason=, empty values left out.
 */
import { EMPLOYER_WATCH_PATH, type WatchTab } from "./constants";

export function employerWatchListHref(tab?: WatchTab): string {
  return tab ? `${EMPLOYER_WATCH_PATH}?tab=${tab}` : EMPLOYER_WATCH_PATH;
}

export function employerWatchNewHref(params: { organizationId?: string | null; cvSubmissionId?: string | null; source?: string | null; reason?: string | null } = {}): string {
  const query = new URLSearchParams();
  const entries: [string, string | null | undefined][] = [
    ["organizationId", params.organizationId],
    ["cv", params.cvSubmissionId],
    ["source", params.source],
    ["reason", params.reason],
  ];
  for (const [key, value] of entries) if (value) query.set(key, value);
  const qs = query.toString();
  return `${EMPLOYER_WATCH_PATH}/new${qs ? `?${qs}` : ""}`;
}

/** The Watch list card on the employer's page. */
export function employerWatchCardHref(organizationId: string): string {
  return `/admin/organizations/${organizationId}#employer-watch`;
}
