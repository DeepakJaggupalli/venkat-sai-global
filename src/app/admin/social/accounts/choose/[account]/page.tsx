import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { socialOAuthChoices } from "@/modules/social/oauth-connect";
import { isSocialOAuthAccount, SOCIAL_ACCOUNT_LABELS, SOCIAL_ACCOUNT_SWITCH, SOCIAL_OAUTH_PROVIDER, SOCIAL_PATHS } from "@/modules/social/rules";

import { SocialOAuthChooseForm } from "../../../_components/oauth-choose-form";

export const metadata: Metadata = { title: "Choose where to post" };

/**
 * After a Google or LinkedIn login that manages several locations or Pages: pick the one to post to
 * (settings.integrations, social.posting and the account's switch). Only names are shown; tokens stay on the server.
 */
export default async function SocialOAuthChoosePage({ params }: { params: Promise<{ account: string }> }) {
  const { account } = await params;
  if (!isSocialOAuthAccount(account)) notFound();
  await requireFeature("social.posting", SOCIAL_ACCOUNT_SWITCH[account]);
  await requireStaff("settings.integrations");
  const choices = await socialOAuthChoices(account);
  const what = account === "google_business" ? "location" : "Page";
  const returnHref = `${SOCIAL_PATHS.accounts}#account-${account}`;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title={`Choose the ${what}`}
        description={`The ${SOCIAL_OAUTH_PROVIDER[account]} login manages more than one ${what}. Posts go to the one you choose; you can change it later by logging in again.`}
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "Post everywhere", href: SOCIAL_PATHS.log },
          { label: "Social accounts", href: SOCIAL_PATHS.accounts },
          { label: `Choose the ${what}` },
        ]}
      />
      {choices ? (
        <SectionCard title={SOCIAL_ACCOUNT_LABELS[account]} headingLevel="h2">
          <SocialOAuthChooseForm account={account} legend={`Post to this ${what}`} options={choices} returnHref={returnHref} />
        </SectionCard>
      ) : (
        <Callout tone="info" title="Nothing to choose" action={{ label: "Back to Social accounts", href: returnHref }}>
          There is no list waiting. Log in with {SOCIAL_OAUTH_PROVIDER[account]} again on Social accounts to see the {what}s you manage.
        </Callout>
      )}
    </div>
  );
}
