import type { NextRequest } from "next/server";

import { getAgeGateForCandidate } from "@/app/talent/onboarding/_lib/state";
import { ActionError, formDataToObject, zodFieldErrors, type ActionResult } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { getRequestMeta, isSameOrigin } from "@/lib/request";
import { getCandidateByUserId } from "@/modules/candidates/guard";
import { getCurrentUser } from "@/modules/identity/session";
import { isFeatureEnabled } from "@/modules/settings";
import { featureOff } from "@/modules/settings/feature-gate";
import { STORY_PHOTO_MAX_BYTES } from "@/modules/worker-stories/rules";
import { storySubmitSchema } from "@/modules/worker-stories/schemas";
import { submitStory, type StoryActor } from "@/modules/worker-stories/worker";

/**
 * POST /stories/submit — a worker sends their story (multipart: the fields of storySubmitSchema plus an optional
 * `photo`, shrunk in the browser so the request stays under the 4.5 MB body limit). Same-origin only. The writer is
 * the signed-in People Portal account (`via=portal`: adults with a verified phone) or the private check-in code
 * (`via=checkin`). Errors carry stable codes the form translates: rate_limited (429), not_eligible, already_shared,
 * link_expired, too_large (413), photo_type, photo_missing, verify_phone, minor, feature_off, invalid.
 */
export const maxDuration = 60;

const BODY_LIMIT = STORY_PHOTO_MAX_BYTES + 256 * 1024;

type Result = ActionResult<{ storyId: string | null }>;

function json(status: number, result: Result): Response {
  return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
}

/** The People Portal writer (null: not signed in, no candidate profile, an erased profile or no recorded date of birth). */
async function portalActor(): Promise<StoryActor | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const candidate = await getCandidateByUserId(user.id);
  if (!candidate || candidate.deletedAt) return null;
  const gate = await getAgeGateForCandidate(candidate);
  if (gate.state === "needs_dob") return null;
  return { via: "portal", user, minor: gate.state === "needs_guardian" || gate.minor };
}

export async function POST(request: NextRequest): Promise<Response> {
  if (await featureOff("site.worker_stories")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  if (!isSameOrigin(request)) return json(403, { ok: false, error: "Please send the form from our website.", code: "csrf" });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > BODY_LIMIT) return json(413, { ok: false, error: "The photo is too large.", fieldErrors: { photo: ["error.too_large"] }, code: "too_large" });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { ok: false, error: "The form could not be read.", code: "invalid" });
  }
  const photo = form.get("photo");
  form.delete("photo");
  const parsed = storySubmitSchema.safeParse(formDataToObject(form));
  if (!parsed.success) return json(400, { ok: false, error: "Please check the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error), code: "invalid" });

  try {
    if (parsed.data.via === "checkin" && (await featureOff("ops.worker_checkins"))) return json(400, { ok: false, error: "This link is not valid any more.", code: "link_expired" });
    // The same switch check as requireCandidate(): no People Portal writes while the portal is off.
    if (parsed.data.via === "portal" && !(await isFeatureEnabled("portal.talent", { portal: "talent" }))) {
      return json(400, { ok: false, error: "This service is switched off at the moment.", code: "feature_off" });
    }
    const actor: StoryActor | null = parsed.data.via === "portal" ? await portalActor() : { via: "checkin", code: parsed.data.code };
    if (!actor) return json(401, { ok: false, error: "Please sign in again.", code: "not_eligible" });
    const meta = await getRequestMeta();
    const upload = photo instanceof File && photo.size > 0 ? { data: new Uint8Array(await photo.arrayBuffer()), name: photo.name, type: photo.type || null } : null;
    const result = await submitStory(actor, parsed.data, upload, { ipHash: meta.ipHash });
    return json(200, { ok: true, data: result });
  } catch (error) {
    if (error instanceof ActionError) {
      const status = error.code === "rate_limited" ? 429 : error.code === "too_large" ? 413 : 400;
      return json(status, { ok: false, error: error.message, fieldErrors: error.fieldErrors, code: error.code });
    }
    logger.error("Worker story submit failed", { errorName: error instanceof Error ? error.name : typeof error });
    return json(500, { ok: false, error: "Something went wrong.", code: "server_error" });
  }
}
