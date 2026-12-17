import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { hmacToken, safeEqual } from "@/lib/crypto";
import { getStaffContext, staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

/**
 * Staff preview of Website text drafts. "Preview drafts" sets the signed cookie `vsg_text_preview`
 * (`<userId>.<expiry ms>.<hmac>`) for `public_text.preview_minutes`. The public pages then show drafts only while the
 * cookie is valid, belongs to the signed-in staff member, that member has content.view, and the switch
 * site.text_preview is on (checked by the runtime). Visitors never see drafts.
 */

export const TEXT_PREVIEW_COOKIE = "vsg_text_preview";
const PURPOSE = "public_text_preview";

function sign(userId: string, expiresAt: number): string {
  return hmacToken(`${userId}.${expiresAt}`, PURPOSE);
}

function parse(value: string | undefined): { userId: string; expiresAt: Date } | null {
  if (!value || value.length > 300) return null;
  const [userId, expiry, mac, ...rest] = value.split(".");
  if (!userId || !expiry || !mac || rest.length || !/^\d{1,15}$/.test(expiry)) return null;
  const expiresAt = Number(expiry);
  if (expiresAt <= Date.now() || !safeEqual(mac, sign(userId, expiresAt))) return null;
  return { userId, expiresAt: new Date(expiresAt) };
}

/** End of the signed-in staff member's own preview, or null (no valid preview cookie of theirs). */
export const previewUntil = cache(async (): Promise<Date | null> => {
  const cookie = parse((await cookies()).get(TEXT_PREVIEW_COOKIE)?.value);
  if (!cookie) return null;
  const ctx = await getStaffContext();
  if (!ctx || ctx.user.id !== cookie.userId || !staffCan(ctx, "content.view")) return null;
  return cookie.expiresAt;
});

export async function startPreview(ctx: StaffContext): Promise<Date> {
  const minutes = Math.min(Math.max(Math.round(await getSetting("public_text.preview_minutes")), 5), 480);
  const expiresAt = Date.now() + minutes * 60_000;
  (await cookies()).set(TEXT_PREVIEW_COOKIE, `${ctx.user.id}.${expiresAt}.${sign(ctx.user.id, expiresAt)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });
  return new Date(expiresAt);
}

export async function endPreview(): Promise<void> {
  (await cookies()).delete(TEXT_PREVIEW_COOKIE);
}
