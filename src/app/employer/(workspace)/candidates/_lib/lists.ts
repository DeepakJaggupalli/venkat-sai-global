import "server-only";

import type { ListChoice } from "@/components/employer-talent/add-to-list-dialog";
import type { OrgContext } from "@/modules/identity/authz";
import { orgCan } from "@/modules/identity/authz";
import { asEmployer } from "@/modules/recruitment/actors";
import { listTalentLists } from "@/modules/recruitment/queries";
import { featureOn } from "@/modules/settings/feature-gate";

/** Active talent lists the member may add to (empty without the lists permission or while Talent lists is switched off). */
export async function loadListChoices(ctx: OrgContext<"employer">): Promise<{ canUseLists: boolean; lists: ListChoice[] }> {
  if (!orgCan(ctx, "employer.candidates.lists") || !(await featureOn("employer.talent_lists"))) return { canUseLists: false, lists: [] };
  const lists = await listTalentLists(asEmployer(ctx), { includeArchived: false });
  return { canUseLists: true, lists: lists.map((l) => ({ id: l.id, name: l.name, itemCount: l.itemCount })) };
}
