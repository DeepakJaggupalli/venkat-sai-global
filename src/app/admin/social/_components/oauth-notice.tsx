import { Callout, type CalloutTone } from "@/components/shared/callout";
import { SOCIAL_ACCOUNT_LABELS, SOCIAL_OAUTH_PROVIDER, type SocialOAuthAccount, type SocialOAuthResult } from "@/modules/social/rules";

/** How a Google or LinkedIn login ended (fixed texts per result code; nothing from the address is printed). */
export function SocialOAuthNotice({ result, account }: { result: SocialOAuthResult; account: SocialOAuthAccount }) {
  const provider = SOCIAL_OAUTH_PROVIDER[account];
  const label = SOCIAL_ACCOUNT_LABELS[account];
  const what = account === "google_business" ? "Business Profile location" : "LinkedIn Page";
  const texts: Record<SocialOAuthResult, { tone: CalloutTone; title: string; text: string }> = {
    connected: { tone: "success", title: `${label} connected`, text: "Posts ticked for this channel now go out through the usual queue. Send a test post to check." },
    check_failed: { tone: "warning", title: `${label}: logged in, but the check did not pass`, text: "Read the problem on the card below, fix it, then press Test connection." },
    choose: { tone: "info", title: `Choose the ${what}`, text: "The login manages more than one. Open the card below and press the choose button." },
    denied: { tone: "warning", title: "The login was cancelled", text: `Nothing was saved. Press Log in with ${provider} again and approve the access when you are ready.` },
    expired: { tone: "warning", title: "The login took too long or was started elsewhere", text: `Press Log in with ${provider} again from this page and finish within 10 minutes.` },
    failed: { tone: "danger", title: `${provider} did not finish the login`, text: "Check the client ID, client secret and redirect address in the app, save the app again if needed, then log in again." },
    none: { tone: "warning", title: `This login manages no ${what}`, text: `Log in with the ${provider} account that is an owner or manager of our ${what}.` },
    not_approved: {
      tone: "warning",
      title: `${provider} has not approved the app yet`,
      text:
        account === "google_business"
          ? "Google must approve Business Profile API access for the Cloud project first, and the APIs must be turned on. Nothing is posted until then."
          : "LinkedIn must approve the app for the Community Management API first, and the login must be an admin of the Page. Nothing is posted until then.",
    },
  };
  const notice = texts[result];
  return (
    <Callout tone={notice.tone} title={notice.title}>
      {notice.text}
    </Callout>
  );
}
