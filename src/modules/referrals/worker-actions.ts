"use server";

import { z } from "zod";

import { requireOnboardedCandidate } from "@/app/talent/_lib/guard";
import { getLocale } from "@/i18n/server";
import { ActionError, createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { assertFeature } from "@/modules/settings/feature-gate";

import type { WorkerLinkResult } from "./attribution";
import { referTranslator, shareHref } from "./i18n";
import { checkinReferralLinkSchema } from "./schemas";
import { getCheckinReferralLink, getMyWorkerReferralLink } from "./worker-service";

/*
 * One tap, no form fields: the worker's identity comes from the session's VERIFIED phone or from the private
 * check-in code, never from the request. Errors carry stable codes that the form translates
 * (components/referrals/labels.ts). No revalidatePath: the form shows the new link from its own state, and a
 * revalidating action would re-render the page and drop that state (and the focus) before the worker sees it. The
 * pages are dynamic and load fresh when opened.
 */

/** People Portal: adults with a verified phone. */
export const getMyReferralLinkAction = createFormAction(z.object({}), async () => {
  await assertFeature("site.referrals", "talent.refer_friend");
  const { user, gate } = await requireOnboardedCandidate();
  if (gate.minor) throw new ActionError("Refer a friend is for adults.", { code: "minor" });
  const link = await getMyWorkerReferralLink(user);
  const result: WorkerLinkResult = { ...link, whatsappHref: shareHref(referTranslator(await getLocale()), link.url) };
  return ok(result);
});

/** The worker's private check-in link (no sign-in: the check-in code is the credential). */
export const getCheckinReferralLinkAction = createFormAction(checkinReferralLinkSchema, async (input) => {
  await assertFeature("ops.worker_checkins", "site.referrals", "talent.refer_friend");
  const meta = await getRequestMeta();
  const link = await getCheckinReferralLink(input.code, { ipHash: meta.ipHash });
  const result: WorkerLinkResult = { ...link, whatsappHref: shareHref(referTranslator(input.lang ?? (await getLocale())), link.url) };
  return ok(result);
});
