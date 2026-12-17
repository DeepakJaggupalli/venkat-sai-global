import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { currentLetterhead } from "@/modules/branding/letterhead";
import { renderSampleLetter } from "@/modules/branding/samples";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { pdfResponse } from "@/server/pdf/pack";

/**
 * GET /admin/settings/branding/sample: a one-page sample letter on the letterhead as it is set now, marked
 * "SAMPLE - not a real letter" (settings.view, brand.look on). No personal data, never cached.
 */
export async function GET(): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download the sample.", { status: 401 });
  if (!staffCan(ctx, "settings.view")) return new Response("You do not have permission to view settings.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("brand.look")) return new Response("The letterhead and email look is switched off in Settings, Modules.", { status: 404 });
  const limit = await rateLimit(`admin:letterhead-sample:${ctx.user.id}`, 30, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });
  const bytes = await renderSampleLetter(await currentLetterhead(), formatDate(new Date(), { timeZone: env().DEFAULT_TIMEZONE }));
  return pdfResponse(bytes, "sample-letterhead.pdf");
}
