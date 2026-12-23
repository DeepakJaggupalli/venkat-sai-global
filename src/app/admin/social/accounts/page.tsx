import type { Metadata } from "next";

import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { env } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { getSettings } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";
import { getSocialAccountsOverview } from "@/modules/social/accounts";
import { latestTestPosts, socialUsageLast24h } from "@/modules/social/queries";
import { isSocialOAuthAccount, SOCIAL_ACCOUNT_LABELS, SOCIAL_ACCOUNTS, SOCIAL_LIMIT_SETTING, SOCIAL_LIMITS_GROUP, SOCIAL_PATHS, type SocialAccount } from "@/modules/social/rules";
import { socialOAuthNoticeSchema } from "@/modules/social/schemas";

import { SettingsGroupCard } from "../../settings/_components/settings-group-card";
import { settingGroups } from "../../settings/_lib/catalog";
import { loadSettingStates } from "../../settings/_lib/settings-admin";
import { SocialAccountCard } from "../_components/account-card";
import { SocialOAuthNotice } from "../_components/oauth-notice";
import { SocialSetupHelp } from "../_components/setup-help";

export const metadata: Metadata = { title: "Social accounts" };

/**
 * Social accounts: connect the Facebook Page, Instagram, the Telegram channel, Google job notices and, while their
 * switches are on, Google Business Profile and LinkedIn (settings.integrations), see each account's status and
 * 24-hour usage, send a test post, and set the limits (settings.manage). Saved values are encrypted and never shown
 * again. The two optional accounts are left out entirely while their switch is off.
 */
export default async function SocialAccountsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("social.posting");
  const ctx = await requireStaff("settings.view");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const limitKeys = settingGroups().find((g) => g.group === SOCIAL_LIMITS_GROUP)?.keys ?? [];
  const [all, usage, tests, limits, states, raw] = await Promise.all([
    getSocialAccountsOverview(),
    socialUsageLast24h(),
    latestTestPosts(),
    getSettings(SOCIAL_ACCOUNTS.map((account) => SOCIAL_LIMIT_SETTING[account])),
    loadSettingStates(limitKeys),
    searchParams,
  ]);
  const overview = all.filter((o) => !isSocialOAuthAccount(o.account) || o.state !== "switched_off");
  const limitOf = (account: SocialAccount): number => limits[SOCIAL_LIMIT_SETTING[account]] as number;
  const shownOAuth = overview.flatMap((o) => (isSocialOAuthAccount(o.account) ? [o.account] : []));
  const accountNames = ["Facebook Page", "Instagram professional account", "Telegram channel", "Google job page notices", ...shownOAuth.map((account) => SOCIAL_ACCOUNT_LABELS[account])];
  const notice = socialOAuthNoticeSchema.parse({ oauth: raw.oauth, account: raw.account });
  const canConnect = staffCan(ctx, "settings.integrations");
  const problems = overview.filter((o) => o.state === "error");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Social accounts"
        description={`Connect our ${accountNames.slice(0, -1).join(", ")} and ${accountNames.at(-1)}. Saved values are encrypted and never shown again. Each account also has its own switch in Modules.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Post everywhere", href: SOCIAL_PATHS.log }, { label: "Social accounts" }]}
      />

      {notice.oauth && notice.account && shownOAuth.includes(notice.account) ? <SocialOAuthNotice result={notice.oauth} account={notice.account} /> : null}

      {!canConnect ? (
        <Callout tone="info" title="View only">
          Connecting, testing and disconnecting accounts needs the Integrations settings permission.
        </Callout>
      ) : null}
      {problems.length ? (
        <Callout tone="danger" title="An account needs attention">
          {problems.map((p) => p.label).join(", ")}: read the problem on the card, then replace the values or press Test connection.
        </Callout>
      ) : null}

      <section aria-labelledby="social-accounts-heading" className="space-y-4">
        <h2 id="social-accounts-heading" className="sr-only">
          Accounts
        </h2>
        <div className="grid gap-6 lg:grid-cols-2">
          {overview.map((o) => (
            <SocialAccountCard
              key={o.account}
              overview={o}
              used={usage[o.account]}
              limit={limitOf(o.account)}
              latestTest={o.account === "google" ? null : (tests.get(o.account) ?? null)}
              canConnect={canConnect}
              timeZone={timeZone}
            />
          ))}
        </div>
      </section>

      <SettingsGroupCard
        group={SOCIAL_LIMITS_GROUP}
        title="Limits and tries"
        description="Posts over an account's limit wait in the queue for the next free slot. Failed posts are tried again after the wait, up to the number of tries."
        keys={limitKeys}
        states={states}
        canEdit={staffCan(ctx, "settings.manage")}
        currencies={[]}
        countries={[]}
        timeZone={timeZone}
      />

      <SocialSetupHelp oauthAccounts={shownOAuth} />
    </div>
  );
}
