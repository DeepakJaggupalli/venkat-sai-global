import "server-only";

import { jobCardsPagePath } from "@/modules/job-cards/layout";
import { featureOn } from "@/modules/settings/feature-gate";

/** The share kit page's "Job cards" header action; none while social.job_cards is off. */
export async function jobCardsHeaderActions(posterId: string): Promise<{ label: string; href: string; variant: "outline" }[]> {
  if (!(await featureOn("social.job_cards"))) return [];
  return [{ label: "Job cards", href: jobCardsPagePath(posterId), variant: "outline" as const }];
}
