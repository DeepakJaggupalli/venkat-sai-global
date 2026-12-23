import { NextResponse } from "next/server";

import { rateLimit } from "@/lib/rate-limit";
import { requireCandidate } from "@/modules/candidates/guard";
import { buildCandidateDataExport } from "@/modules/candidates/export";
import { moreRecordsForExport } from "@/modules/privacy/export-more";
import { featureOn } from "@/modules/settings/feature-gate";

import { getAgeGateForCandidate } from "../../onboarding/_lib/state";
import { buildMyDataSummary, myDataForFile } from "../_lib/my-data";

/**
 * Immediate copy of the candidate's own data as JSON (DPDP right of access). The profile part is built by the
 * candidates module (which audits it). With `privacy.self_service` on, the file also lists the CVs, applications
 * (candidate-facing stage only), bookings, documents (never numbers), consents and message metadata from the same
 * builder as the "What we hold" page (format venkat-sai-global.my-data, version 2); with `privacy.download_more` also on,
 * document requests, interview scores, call-back requests and travel steps (same version: added keys only). Uploaded files come with a full
 * export request handled by the Venkat Sai team. Read-only GET, never cached.
 */
export async function GET() {
  const session = await requireCandidate();
  const gate = await getAgeGateForCandidate(session.candidate);
  if (gate.state !== "complete") return new NextResponse(null, { status: 303, headers: { Location: "/talent/onboarding" } });
  const limit = await rateLimit(`talent-data-download:${session.user.id}`, 5, 3600);
  if (!limit.allowed) return new NextResponse("Too many downloads. Please try again later.", { status: 429, headers: { "Retry-After": "3600" } });

  const profile = await buildCandidateDataExport({ kind: "self", session });
  const data = (await featureOn("privacy.self_service"))
    ? {
        format: "venkat-sai-global.my-data",
        version: 2,
        generatedAt: new Date().toISOString(),
        profile,
        ...myDataForFile(
          await buildMyDataSummary(session, { mode: "file" }),
          (await featureOn("privacy.download_more")) ? await moreRecordsForExport(session.user.id) : undefined,
        ),
      }
    : profile;
  const filename = `venkat-sai-global-my-data-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
