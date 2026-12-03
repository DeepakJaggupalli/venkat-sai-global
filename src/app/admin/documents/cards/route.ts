import { renderIdCardSheets } from "@/modules/documents/bulk-print";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";

export const maxDuration = 60;

/** GET /admin/documents/cards?q= — approved trade test wallet cards, 10 per A4 sheet with cut marks. */
export async function GET(request: Request): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (!staffCan(ctx, "training.certificates")) return new Response("Forbidden", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("documents.enabled", "documents.bulk_print", "documents.trade_test_certificates")) return new Response("Card printing is switched off in Settings, Modules.", { status: 404 });
  const out = await renderIdCardSheets(ctx, { q: new URL(request.url).searchParams.get("q") ?? undefined });
  if (!out) return new Response("No approved trade test cards for this filter.", { status: 404 });
  return new Response(Buffer.from(out.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Trade-test-cards-${new Date().toISOString().slice(0, 10)}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Documents-Count": String(out.count),
    },
  });
}
