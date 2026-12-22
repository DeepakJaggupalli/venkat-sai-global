import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getStaffContext } from "@/modules/identity/authz";
import { resolveScheduleDownload } from "@/modules/exports/schedules";

/**
 * GET /admin/exports/schedules/<id>/download — the link in a weekly export notice. Only a recipient who still holds
 * the list's permission, while the switches are on; then a redirect to the list's own download with the saved
 * filters, columns and format, which checks again, masks for this person and logs the download.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  const ctx = await getStaffContext();
  if (!ctx) return NextResponse.redirect(new URL(`/sign-in?returnTo=${encodeURIComponent(request.nextUrl.pathname)}`, request.nextUrl), 302);
  const result = await resolveScheduleDownload(ctx, id);
  if (!result.ok) return new Response(result.message, { status: result.status });
  return NextResponse.redirect(new URL(result.href, request.nextUrl), 302);
}
