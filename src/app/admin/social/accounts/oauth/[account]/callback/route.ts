import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { finishSocialOAuth, SOCIAL_OAUTH_COOKIE, SOCIAL_OAUTH_COOKIE_PATH, socialOAuthAccountOn } from "@/modules/social/oauth-connect";
import { isSocialOAuthAccount, SOCIAL_PATHS, socialOAuthChoosePath, type SocialOAuthResult } from "@/modules/social/rules";

/**
 * GET /admin/social/accounts/oauth/<account>/callback: Google or LinkedIn sends the owner back here after the login.
 * The state must match the cookie set by the start route (same staff member, under 10 minutes). The code is swapped
 * for tokens (saved encrypted); the owner lands on Social accounts with a fixed result code, or on the chooser when
 * the login manages several locations or Pages. Nothing from the provider is echoed into the page.
 */
const querySchema = z.object({
  code: z.string().min(1).max(2000).optional().catch(undefined),
  state: z.string().min(1).max(200).optional().catch(undefined),
  error: z.string().min(1).max(200).optional().catch(undefined),
});

export async function GET(request: NextRequest, { params }: { params: Promise<{ account: string }> }): Promise<Response> {
  const { account } = await params;
  if (!isSocialOAuthAccount(account) || !(await socialOAuthAccountOn(account))) return new NextResponse("Not found", { status: 404 });
  const ctx = await getStaffContext();
  if (!ctx) return new NextResponse("Sign in as staff first, then log in again from Social accounts.", { status: 401 });
  if (!staffCan(ctx, "settings.integrations")) return new NextResponse("You do not have permission to connect social accounts.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new NextResponse(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });

  const query = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  let result: SocialOAuthResult;
  try {
    result = await finishSocialOAuth(ctx, account, query, request.cookies.get(SOCIAL_OAUTH_COOKIE)?.value);
  } catch (error) {
    logger.warn("social oauth: the login could not be finished", { account, errorName: error instanceof Error ? error.name : "unknown" });
    result = "failed";
  }
  const target = result === "choose" ? socialOAuthChoosePath(account) : `${SOCIAL_PATHS.accounts}?oauth=${result}&account=${account}#account-${account}`;
  const response = NextResponse.redirect(absoluteUrl(target), 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  // The state works once.
  response.cookies.set(SOCIAL_OAUTH_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: SOCIAL_OAUTH_COOKIE_PATH, maxAge: 0 });
  return response;
}
