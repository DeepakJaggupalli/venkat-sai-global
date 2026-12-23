import { NextResponse, type NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { SOCIAL_OAUTH_COOKIE, SOCIAL_OAUTH_COOKIE_PATH, SOCIAL_OAUTH_TTL_SECONDS, socialOAuthAccountOn, startSocialOAuth } from "@/modules/social/oauth-connect";
import { isSocialOAuthAccount, SOCIAL_PATHS } from "@/modules/social/rules";

/**
 * GET /admin/social/accounts/oauth/<google_business|linkedin>: start the owner's login at Google or LinkedIn
 * (settings.integrations, social.posting and the account's switch). A random state goes into an encrypted httpOnly
 * SameSite=Lax cookie for the callback; the browser is sent to the provider.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ account: string }> }): Promise<Response> {
  const { account } = await params;
  if (!isSocialOAuthAccount(account) || !(await socialOAuthAccountOn(account))) return new NextResponse("Not found", { status: 404 });
  const ctx = await getStaffContext();
  if (!ctx) return new NextResponse("Sign in as staff first.", { status: 401 });
  if (!staffCan(ctx, "settings.integrations")) return new NextResponse("You do not have permission to connect social accounts.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new NextResponse(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });

  let started: { location: string; cookie: string };
  try {
    started = await startSocialOAuth(ctx, account);
  } catch (error) {
    if (!(error instanceof ActionError)) logger.warn("social oauth: could not start the login", { account, errorName: error instanceof Error ? error.name : "unknown" });
    return NextResponse.redirect(absoluteUrl(`${SOCIAL_PATHS.accounts}?oauth=failed&account=${account}#account-${account}`), 303);
  }
  const response = NextResponse.redirect(started.location, 302);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(SOCIAL_OAUTH_COOKIE, started.cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: SOCIAL_OAUTH_COOKIE_PATH,
    maxAge: SOCIAL_OAUTH_TTL_SECONDS,
  });
  return response;
}
