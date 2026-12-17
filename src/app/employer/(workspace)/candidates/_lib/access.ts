import "server-only";

import { notFound } from "next/navigation";

import { orgCan, type OrgContext } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * A candidate's profile page follows Find candidates (employer.candidate_search). While search is off it stays open
 * from the pipeline (employer.pipeline on, member with employer.pipeline.view) and from talent lists
 * (employer.talent_lists on, member with employer.candidates.lists), which link to it; otherwise "page not found".
 * Returns where the page's breadcrumb and back link point (an area that is switched on).
 */
export type CandidateProfileBack = { href: string; label: string; backLabel: string };

export async function requireCandidateProfileAccess(ctx: OrgContext<"employer">): Promise<CandidateProfileBack> {
  const on = await enabledFeatures();
  const searchOn = on.has("employer.candidate_search");
  const fromPipeline = on.has("employer.pipeline") && orgCan(ctx, "employer.pipeline.view");
  const fromLists = on.has("employer.talent_lists") && orgCan(ctx, "employer.candidates.lists");
  if (searchOn) return { href: "/employer/candidates", label: "Find candidates", backLabel: "Back to search" };
  if (fromPipeline) return { href: "/employer/pipeline", label: "Pipeline", backLabel: "Back to the pipeline" };
  if (fromLists) return { href: "/employer/lists", label: "Talent lists", backLabel: "Back to talent lists" };
  notFound();
}
