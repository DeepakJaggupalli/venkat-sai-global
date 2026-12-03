import { getPaymentByCode, renderReceiptPdf } from "@/modules/upi/service";
import { featureOff } from "@/modules/settings/feature-gate";

/** GET /pay/<code>/receipt — receipt PDF once staff confirmed the payment (the code is the payer's private link). */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }): Promise<Response> {
  if (await featureOff("payments.upi")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const { code } = await params;
  const p = await getPaymentByCode(code);
  if (!p || p.status !== "confirmed") return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const bytes = await renderReceiptPdf(p);
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Receipt-${p.receiptNumber}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
