import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request";
import { findDocumentByVerificationCode, renderIdCard } from "@/modules/documents/service";
import { featureOff } from "@/modules/settings/feature-gate";

/** GET /verify-certificate/XXXX-XXXX-XXXX/card — the wallet card of an approved trade test certificate. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }): Promise<Response> {
  if (await featureOff("documents.enabled", "documents.trade_test_certificates")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const { code } = await params;
  const meta = await getRequestMeta();
  const limited = await rateLimit(`certificate-verify:${meta.ipHash ?? "unknown"}`, 30, 10 * 60);
  if (!limited.allowed) return new Response("Too many requests. Please wait a few minutes.", { status: 429, headers: { "Retry-After": "600" } });
  let decoded = code;
  try {
    decoded = decodeURIComponent(code);
  } catch {
    // Malformed escapes simply do not match.
  }
  const doc = await findDocumentByVerificationCode(decoded.slice(0, 32));
  const out = doc && doc.status === "approved" ? await renderIdCard(doc) : null;
  if (!out) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  return new Response(Buffer.from(out.bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${out.filename}"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
  });
}
