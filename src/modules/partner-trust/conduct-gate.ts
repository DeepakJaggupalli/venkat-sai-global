import "server-only";

import { and, eq } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { partnerConductAcceptances } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import type { OrgContext } from "@/modules/identity/authz";
import { isFeatureEnabled } from "@/modules/settings";

import { PARTNER_CONDUCT } from "./conduct";

/**
 * Submission gate (called by recruitment's submitCandidateByPartner): the acting partner member must have accepted
 * the current code of conduct for this organisation. Lifted while ops.partner_trust is off. Imports only the
 * database, settings and its own conduct text, so recruitment can call it without an import cycle.
 */
export async function assertPartnerConductAccepted(ctx: OrgContext<"recruitment_partner">, tx: DbOrTx = db): Promise<void> {
  if (!(await isFeatureEnabled("ops.partner_trust"))) return;
  const [row] = await tx
    .select({ id: partnerConductAcceptances.id })
    .from(partnerConductAcceptances)
    .where(
      and(
        eq(partnerConductAcceptances.organizationId, ctx.organization.id),
        eq(partnerConductAcceptances.userId, ctx.user.id),
        eq(partnerConductAcceptances.version, PARTNER_CONDUCT.version),
      ),
    )
    .limit(1);
  if (!row) {
    throw new ActionError("Accept the code of conduct before you submit candidates. Open Code of conduct in the menu: it takes a minute.", { code: "conduct_not_accepted" });
  }
}
