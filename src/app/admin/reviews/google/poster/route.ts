import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { getGoogleReviewUrl, renderGoogleReviewPoster } from "@/modules/worker-reviews/google";

/** A4 PDF poster with the Google review QR code, to print for the office. */
export async function GET(): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.manage")) return new Response("Forbidden", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("admin.google_reviews")) return new Response("Not found", { status: 404 });
  const link = await getGoogleReviewUrl();
  if (!link) return new Response("Add the Google review link first.", { status: 404 });
  const pdf = await renderGoogleReviewPoster(link);
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="google-review-poster.pdf"', "Cache-Control": "no-store" },
  });
}
