import type { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { logDataAccess } from "@/modules/audit";
import { loadLetterhead } from "@/modules/branding/letterhead";
import { addPackCover, buildPackRows, CANDIDATE_PACK_PERMISSIONS, packCoverModel, packFilename, renderPackSummary, type PackRow } from "@/modules/bookings/pack";
import { getSlotForStaff, listBookingPackLinks } from "@/modules/bookings/queries";
import { buildCandidatePack } from "@/modules/candidates/cv-pack";
import { getStaffContext, staffCan, type StaffContext } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { buildCvSubmissionPack } from "@/modules/operations/cv-pack";
import { featureOff } from "@/modules/settings/feature-gate";
import { pdfResponse } from "@/server/pdf/pack";

/**
 * GET /admin/bookings/[id]/pack — everyone booked on one date in a single PDF for the interview (or test) panel: a
 * cover with the date and a numbered table, then each person's CV pack (People Portal profile or CV submission under
 * the booking's name: the same packs and file checks as the single downloads, each logged by its module), or a
 * one-page summary of the booking when none is attached (see packSource). Bookings permission + candidates.view +
 * candidates.view_documents; at most PACK_MAX_PEOPLE people; the download itself is logged against the date.
 */
export const maxDuration = 60;

/** People whose documents are built at the same time (each pack reads the database and files). */
const BUILD_CONCURRENCY = 4;

async function personPdf(ctx: StaffContext, row: PackRow): Promise<Uint8Array> {
  const { source } = row;
  const pack =
    source.kind === "candidate"
      ? await buildCandidatePack(ctx, source.candidateId, "cv")
      : source.kind === "cv_submission"
        ? await buildCvSubmissionPack(ctx, source.cvSubmissionId, "cv")
        : null;
  return pack ? pack.bytes : renderPackSummary(row, await loadLetterhead("packs"));
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download documents.", { status: 401 });
  if (!staffCan(ctx, CANDIDATE_PACK_PERMISSIONS)) return new Response("You do not have permission to open candidate documents.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("ops.interview_packs")) return new Response("Candidate packs are switched off in Settings, Modules.", { status: 404 });
  const limit = await rateLimit(`admin:slot-pack:${ctx.user.id}`, 20, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });
  const { id } = await params;
  try {
    const detail = await getSlotForStaff(ctx, id, { log: false });
    if (!detail) return new Response("This date could not be found.", { status: 404 });
    const { rows, total } = buildPackRows(detail.bookings, await listBookingPackLinks(ctx, detail.slot.id), detail.slot.kind);
    if (!rows.length) return new Response("Nobody is booked on this date.", { status: 404 });

    // Each person's pages in table order (a few people at a time), then the cover in front with their start pages.
    const out = await PDFDocument.create();
    const starts: number[] = [];
    for (let i = 0; i < rows.length; i += BUILD_CONCURRENCY) {
      const parts = await Promise.all(rows.slice(i, i + BUILD_CONCURRENCY).map((row) => personPdf(ctx, row)));
      for (const bytes of parts) {
        const part = await PDFDocument.load(bytes);
        starts.push(out.getPageCount());
        for (const page of await out.copyPages(part, part.getPageIndices())) out.addPage(page);
      }
    }
    await addPackCover(out, packCoverModel({ slot: detail.slot, courseTitle: detail.courseTitle, rows, total, now: new Date() }), rows, starts, await loadLetterhead("packs"));
    const bytes = await out.save();
    await logDataAccess({
      actorUserId: ctx.user.id,
      subjectType: "booking_slot",
      subjectId: detail.slot.id,
      dataCategory: "documents",
      accessType: "download",
      reason: "Candidate pack PDF (everyone booked on a date)",
      metadata: { slotCode: detail.slot.code, bookings: rows.map((r) => r.booking.code), booked: total, pages: out.getPageCount() },
    });
    return pdfResponse(bytes, packFilename(detail.slot));
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "forbidden" ? 403 : 400 });
    logger.error("Candidate pack for a date failed", { error });
    return new Response("The pack could not be created. Please try again.", { status: 500 });
  }
}
