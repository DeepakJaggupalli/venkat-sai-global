import type { NextRequest } from "next/server";

import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { ActionError, formDataToObject, zodFieldErrors, type ActionResult } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { getRequestMeta, isSameOrigin } from "@/lib/request";
import { getCurrentUser } from "@/modules/identity/session";
import { featureOff } from "@/modules/settings/feature-gate";
import { VERIFY_STAFF_PATH } from "@/modules/staff-check/links";
import { REPORT_EVIDENCE_MAX_BYTES } from "@/modules/staff-check/rules";
import { fraudReportSchema } from "@/modules/staff-check/schemas";
import { submitFraudReport } from "@/modules/staff-check/service";
import type { FraudReportResult } from "@/modules/staff-check/types";

/**
 * POST /verify-staff/report — the public "Report a fake job, agent or message" form (multipart: fields + an optional
 * `evidence` screenshot or PDF, shrunk in the browser). A route handler rather than a Server Action because the file
 * travels in the same request (up to 4 MB; Server Actions are capped lower). No account needed. Same-origin only;
 * honeypot, rate limits and the file checks are enforced by the staff-check module.
 *
 * `Accept: application/json` (the enhanced form) → ActionResult JSON. Plain form posts (no JavaScript) are redirected
 * back to /verify-staff with the reference (and `paid=1` when money was already paid, for the cyber-crime advice) or an
 * error flag, in the language of the form.
 */
export const maxDuration = 60;

const BODY_LIMIT = REPORT_EVIDENCE_MAX_BYTES + 256 * 1024;

function respond(request: NextRequest, status: number, result: ActionResult<FraudReportResult>, lang: string, paid = false): Response {
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  if (wantsJson) return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
  const outcome = result.ok ? `reported=${encodeURIComponent(result.data?.code ?? "1")}${paid ? "&paid=1" : ""}` : `report_error=${result.code === "rate_limited" ? "rate_limited" : "invalid"}`;
  // Relative Location (RFC 9110): stays on the host the browser used.
  return new Response(null, { status: 303, headers: { Location: `${VERIFY_STAFF_PATH}?lang=${lang}&${outcome}#report`, "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<Response> {
  if (await featureOff("site.staff_check")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  if (!isSameOrigin(request)) return respond(request, 403, { ok: false, error: "Please send the form from our website.", code: "csrf" }, DEFAULT_LOCALE);
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > BODY_LIMIT) {
    return respond(request, 413, { ok: false, error: "The file is larger than 4 MB.", fieldErrors: { evidence: ["The file is larger than 4 MB"] }, code: "too_large" }, DEFAULT_LOCALE);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return respond(request, 400, { ok: false, error: "The form could not be read. Please try again.", code: "bad_request" }, DEFAULT_LOCALE);
  }
  const rawLang = form.get("locale");
  const lang = typeof rawLang === "string" && isLocale(rawLang) ? rawLang : DEFAULT_LOCALE;
  const evidence = form.get("evidence");
  const parsed = fraudReportSchema.safeParse(formDataToObject(form));
  if (!parsed.success) return respond(request, 400, { ok: false, error: "Please check the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error), code: "invalid" }, lang);

  try {
    const [meta, user] = await Promise.all([getRequestMeta(), getCurrentUser()]);
    const upload = evidence instanceof File && evidence.size > 0 ? { data: new Uint8Array(await evidence.arrayBuffer()), name: evidence.name, type: evidence.type || null } : null;
    const result = await submitFraudReport(parsed.data, upload, { ipHash: meta.ipHash, user });
    return respond(request, 200, { ok: true, data: result, message: "Thank you. We have received your report." }, lang, parsed.data.paidMoney === "yes");
  } catch (error) {
    if (error instanceof ActionError) return respond(request, error.code === "rate_limited" ? 429 : 400, { ok: false, error: error.message, fieldErrors: error.fieldErrors, code: error.code }, lang);
    logger.error("Fake job report failed", { error });
    return respond(request, 500, { ok: false, error: "Something went wrong while sending your report. Please try again, or call us.", code: "server_error" }, lang);
  }
}
