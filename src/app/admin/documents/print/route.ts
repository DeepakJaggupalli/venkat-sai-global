import { ISSUED_DOCUMENT_KINDS, type IssuedDocumentKind } from "@/modules/documents/content";
import { renderDocumentsForPrint } from "@/modules/documents/bulk-print";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";

export const maxDuration = 60;

/** GET /admin/documents/print?kind=&q= — every approved certificate and letter on the current filter, in one PDF. */
export async function GET(request: Request): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (!staffCan(ctx, "training.certificates")) return new Response("Forbidden", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("documents.enabled", "documents.bulk_print")) return new Response("Bulk printing is switched off in Settings, Modules.", { status: 404 });
  const params = new URL(request.url).searchParams;
  const kindParam = params.get("kind");
  const kind = (ISSUED_DOCUMENT_KINDS as readonly string[]).includes(kindParam ?? "") ? (kindParam as IssuedDocumentKind) : undefined;
  const out = await renderDocumentsForPrint(ctx, { kind, q: params.get("q") ?? undefined });
  if (!out) return new Response("Nothing approved to print for this filter.", { status: 404 });
  return new Response(Buffer.from(out.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Certificates-and-letters-${new Date().toISOString().slice(0, 10)}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Documents-Count": String(out.count),
    },
  });
}
