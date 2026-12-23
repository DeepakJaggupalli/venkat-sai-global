import { PlugZap, Send, Unplug } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SocialAccountOverview } from "@/modules/social/accounts";
import { disconnectSocialAccountAction, sendSocialTestPostAction, testSocialAccountAction } from "@/modules/social/actions";
import type { SocialLogItem } from "@/modules/social/queries";
import {
  isSocialOAuthAccount,
  SOCIAL_OAUTH_NOT_CONNECTED,
  SOCIAL_OAUTH_PROVIDER,
  SOCIAL_PATHS,
  SOCIAL_STATUS_LABELS,
  SOCIAL_TEST_POST_CHANNELS,
  socialLogHref,
  type SocialTestPostChannel,
} from "@/modules/social/rules";

import { SocialConnectForm } from "./connect-form";
import { SocialOAuthConnectPanel } from "./oauth-connect-panel";

type LatestTest = Pick<SocialLogItem, "id" | "status" | "error" | "externalUrl" | "createdAt">;

const STATE_BADGE = {
  switched_off: { tone: "neutral", label: "Switched off" },
  not_connected: { tone: "neutral", label: "Not connected" },
  connected: { tone: "success", label: "Connected" },
  error: { tone: "danger", label: "Problem" },
} as const;

function isTestPostChannel(account: string): account is SocialTestPostChannel {
  return (SOCIAL_TEST_POST_CHANNELS as readonly string[]).includes(account);
}

function StatusLine({ overview, timeZone }: { overview: SocialAccountOverview; timeZone: string }) {
  switch (overview.state) {
    case "switched_off":
      return (
        <span>
          Switched off.{" "}
          <Link href={SOCIAL_PATHS.modules} className="font-medium text-teal-strong underline-offset-4 hover:underline">
            Switch it on in Modules
          </Link>
        </span>
      );
    case "not_connected":
      if (isSocialOAuthAccount(overview.account)) {
        const provider = SOCIAL_OAUTH_PROVIDER[overview.account];
        return (
          <span>
            {overview.choosing
              ? `Logged in. Choose the ${overview.account === "google_business" ? "location" : "Page"} to post to.`
              : overview.saved
                ? `${SOCIAL_OAUTH_NOT_CONNECTED}: the app is saved, now log in with ${provider}.`
                : `${SOCIAL_OAUTH_NOT_CONNECTED}. Nothing is posted until the owner connects an account.`}
          </span>
        );
      }
      return <span>{overview.needsFacebook ? "Not connected. Connect the Facebook Page first: Instagram posts through it." : "Not connected."}</span>;
    case "connected":
      return (
        <span>
          Connected{overview.name ? ` as ${overview.name}` : ""}
          {overview.checkedAt ? (
            <>
              {" "}
              (checked <DateText value={overview.checkedAt} mode="datetime" timeZone={timeZone} />)
            </>
          ) : null}
        </span>
      );
    case "error":
      return <span className="text-danger-strong">Problem: {overview.error}</span>;
  }
}

/** One account: status, 24-hour usage, the last test post, and (settings.integrations) connect, test and disconnect. */
export function SocialAccountCard({
  overview,
  used,
  limit,
  latestTest,
  canConnect,
  timeZone,
}: {
  overview: SocialAccountOverview;
  used: number;
  limit: number;
  latestTest: LatestTest | null;
  canConnect: boolean;
  timeZone: string;
}) {
  const badge = STATE_BADGE[overview.state];
  const switchedOn = overview.state !== "switched_off";
  const connected = overview.state === "connected" || overview.state === "error";
  const testChannel = isTestPostChannel(overview.account) ? overview.account : null;

  return (
    <SectionCard
      id={`account-${overview.account}`}
      title={overview.label}
      headingLevel="h3"
      action={
        <StatusBadge tone={badge.tone} size="sm">
          {badge.label}
        </StatusBadge>
      }
    >
      <div className="space-y-4">
        <KeyValueList
          dense
          items={[
            { key: "status", label: "Status", value: <StatusLine overview={overview} timeZone={timeZone} /> },
            { key: "usage", label: "Posts in the last 24 hours", value: `${used} of ${limit}` },
            ...(testChannel
              ? [
                  {
                    key: "test",
                    label: "Last test post",
                    value: latestTest ? (
                      <span>
                        {SOCIAL_STATUS_LABELS[latestTest.status]}, <DateText value={latestTest.createdAt} mode="datetime" timeZone={timeZone} />
                        {latestTest.error ? `: ${latestTest.error}` : ""}{" "}
                        <Link
                          href={socialLogHref({ sourceType: "test", channel: testChannel })}
                          className="font-medium text-teal-strong underline-offset-4 hover:underline"
                        >
                          See in Posted to
                        </Link>
                      </span>
                    ) : (
                      "None yet"
                    ),
                  },
                ]
              : []),
          ]}
        />

        {canConnect ? (
          <>
            {overview.saved ? (
              <div className="flex flex-wrap gap-2">
                {switchedOn && connected ? (
                  <ActionButton action={testSocialAccountAction.bind(null, { account: overview.account })} icon={<PlugZap aria-hidden />}>
                    Test connection
                  </ActionButton>
                ) : null}
                {testChannel && overview.state === "connected" ? (
                  <ActionButton
                    action={sendSocialTestPostAction.bind(null, { channel: testChannel })}
                    icon={<Send aria-hidden />}
                    confirm={{
                      title: `Send a test post to ${overview.label}?`,
                      description: "A real post goes live on this account, linking to our home page with the newest requirement poster picture. You can delete it there afterwards.",
                      confirmLabel: "Send test post",
                    }}
                  >
                    Test post
                  </ActionButton>
                ) : null}
                <ActionButton
                  action={disconnectSocialAccountAction.bind(null, { account: overview.account })}
                  icon={<Unplug aria-hidden />}
                  variant="ghost"
                  confirm={{
                    title: `Disconnect ${overview.label}?`,
                    description: isSocialOAuthAccount(overview.account)
                      ? "The login is withdrawn and the saved app and tokens are deleted. Waiting posts for this account are skipped until it is connected again."
                      : "The saved values are deleted. Waiting posts for this account are skipped until it is connected again.",
                    confirmLabel: "Disconnect",
                    destructive: true,
                  }}
                >
                  Disconnect
                </ActionButton>
              </div>
            ) : null}
            {!switchedOn || overview.needsFacebook ? null : isSocialOAuthAccount(overview.account) ? (
              <details className="rounded-lg border p-4" open={!connected}>
                <summary className="cursor-pointer text-sm font-medium">{connected ? "Log in again or replace the app" : "Connect this account"}</summary>
                <div className="pt-4">
                  <SocialOAuthConnectPanel account={overview.account} overview={overview} />
                </div>
              </details>
            ) : (
              <details className="rounded-lg border p-4" open={!overview.saved}>
                <summary className="cursor-pointer text-sm font-medium">{overview.saved ? "Replace the saved values" : "Connect this account"}</summary>
                <div className="pt-4">
                  <SocialConnectForm account={overview.account} saved={overview.saved} />
                </div>
              </details>
            )}
          </>
        ) : null}
      </div>
    </SectionCard>
  );
}
