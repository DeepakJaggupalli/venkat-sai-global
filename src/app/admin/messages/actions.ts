"use server";

import { z } from "zod";

import type { SelectOption } from "@/components/shared/types";
import { requireStaff } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";

import { searchPeople } from "./_lib/queries";

const querySchema = z.string().trim().min(3).max(120);

/** Staff-only people search for starting a conversation (names + masked contacts). */
export async function searchPeopleAction(query: string): Promise<SelectOption[]> {
  const ctx = await requireStaff(["orgs.view", "candidates.view"], "any");
  // Messages switched off (messages.portal): nobody can start a conversation, so there is nothing to search.
  if (await featureOff("messages.portal")) return [];
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) return [];
  return searchPeople(parsed.data, ctx.user.id);
}
