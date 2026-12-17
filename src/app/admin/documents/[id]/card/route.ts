import { isUuid } from "@/app/admin/pipeline/_shared/server";
import { db } from "@/db";
import { issuedDocuments } from "@/db/schema";
import { renderIdCard } from "@/modules/documents/service";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { eq } from "drizzle-orm";

/** GET /admin/documents/{id}/card — wallet card for a trade test certificate (staff; "DRAFT" until approved). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (await featureOff("documents.enabled")) return new Response("Not found", { status: 404 });
  if (!staffCan(ctx, "training.certificates")) return new Response("Forbidden", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  const [row] = await db.select().from(issuedDocuments).where(eq(issuedDocuments.id, id)).limit(1);
  const out = row ? await renderIdCard(row) : null;
  if (!out) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(out.bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${out.filename}"`, "Cache-Control": "private, no-store" } });
}
