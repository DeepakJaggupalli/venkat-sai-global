import { ListChecks, LogIn } from "lucide-react";
import Link from "next/link";

import { CopyButton } from "@/components/shared/copy-button";
import { Button } from "@/components/ui/button";
import type { SocialAccountOverview } from "@/modules/social/accounts";
import { socialOAuthRedirectUri } from "@/modules/social/oauth";
import { SOCIAL_OAUTH_PROVIDER, socialOAuthChoosePath, socialOAuthStartPath, type SocialOAuthAccount } from "@/modules/social/rules";

import { SocialOAuthAppForm } from "./oauth-app-form";

/**
 * Connect Google Business Profile or LinkedIn: 1. register the redirect address in the provider's app, 2. save the
 * app's client ID and secret, 3. log in at the provider (the password is typed there, never here), 4. choose the
 * location or Page when the login manages several.
 */
export function SocialOAuthConnectPanel({ account, overview }: { account: SocialOAuthAccount; overview: SocialAccountOverview }) {
  const provider = SOCIAL_OAUTH_PROVIDER[account];
  const redirectUri = socialOAuthRedirectUri(account);

  return (
    <div className="space-y-5">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Get the one-time approval and make the app (see How to connect each account below).</li>
        <li>Add the redirect address below to the app.</li>
        <li>Save the app&apos;s client ID and client secret.</li>
        <li>Press Log in with {provider} and approve. Your password is typed at {provider}, never here.</li>
      </ol>

      <div className="space-y-1">
        <p className="text-sm font-medium">Redirect address</p>
        <div className="flex items-center gap-2 rounded-md border bg-surface-subtle px-3 py-2">
          <code className="min-w-0 flex-1 break-all text-xs">{redirectUri}</code>
          <CopyButton value={redirectUri} label="redirect address" />
        </div>
      </div>

      <SocialOAuthAppForm account={account} saved={overview.saved} />

      {overview.saved ? (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {/* A plain link: the start route answers with a redirect to the provider (never prefetched). */}
          <Button asChild>
            <a href={socialOAuthStartPath(account)}>
              <LogIn aria-hidden />
              {overview.state === "connected" || overview.state === "error" ? `Log in with ${provider} again` : `Log in with ${provider}`}
            </a>
          </Button>
          {overview.choosing ? (
            <Button asChild variant="outline">
              <Link href={socialOAuthChoosePath(account)}>
                <ListChecks aria-hidden />
                {account === "google_business" ? "Choose the location" : "Choose the Page"}
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
