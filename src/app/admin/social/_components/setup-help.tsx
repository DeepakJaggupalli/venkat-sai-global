import { SectionCard } from "@/components/shared/section-card";
import type { SocialOAuthAccount } from "@/modules/social/rules";

type Step = { title: string; items: string[]; source: { label: string; href: string } };

/** The optional accounts that connect by logging in (shown only while their switch is on). */
const OAUTH_STEPS: Record<SocialOAuthAccount, Step> = {
  google_business: {
    title: "Google Business Profile",
    items: [
      "You need to be an owner or manager of the company's Business Profile on Google.",
      "In Google Cloud, make a project and ask for Business Profile API access with Google's request form. Google reviews it once; this can take some days. Then turn on the My Business Account Management, Business Information and Google My Business APIs.",
      "Make an OAuth client of type Web application and add the redirect address shown on the card. Set the consent screen to the company's details.",
      "Save the client ID and client secret on the card, press Log in with Google and approve. Your password is typed at Google only.",
      "Google updates allow up to 1500 characters; the caption is shortened to fit, with the link on a Learn more button.",
    ],
    source: { label: "Google: Business Profile APIs, prerequisites", href: "https://developers.google.com/my-business/content/prereqs" },
  },
  linkedin: {
    title: "LinkedIn Page",
    items: [
      "You need to be an admin of the company's LinkedIn Page.",
      "In the LinkedIn developer portal, make an app linked to the company Page and ask for the Community Management API product. LinkedIn reviews it once.",
      "On the app's Auth tab, add the redirect address shown on the card. The login asks for w_organization_social, r_organization_social and rw_organization_admin (to list the Pages you manage).",
      "Save the client ID and client secret on the card, press Log in with LinkedIn and approve. Your password is typed at LinkedIn only.",
      "Without a refresh token from LinkedIn the login lasts about 60 days; the card then asks you to log in again.",
    ],
    source: { label: "LinkedIn: Posts API (Community Management)", href: "https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api" },
  },
};

const STEPS: Step[] = [
  {
    title: "Facebook Page",
    items: [
      "You need to be an admin of the company's Facebook Page and own a Meta app (developers.facebook.com, type Business).",
      "Give the app these permissions: pages_manage_posts, pages_read_engagement, and for Instagram also instagram_basic and instagram_content_publish.",
      "Make a long-lived Page access token for the Page (a system user token in Business settings does not expire) and copy the Page ID.",
      "Paste both below and press Save and test. The check shows the Page name when it works.",
    ],
    source: { label: "Meta: Pages API, publishing posts", href: "https://developers.facebook.com/docs/pages-api/posts" },
  },
  {
    title: "Instagram",
    items: [
      "The Instagram account must be a professional account (Business or Creator) linked to the Facebook Page above.",
      "Connect the Facebook Page first: Instagram posts are made with the Page token.",
      "Paste the Instagram professional account ID (a number). Instagram allows 50 posts made through its API in a rolling 24 hours; stories count too.",
      "Every Instagram post needs a picture, so items without one are skipped.",
    ],
    source: { label: "Meta: Instagram content publishing", href: "https://developers.facebook.com/docs/instagram-platform/content-publishing" },
  },
  {
    title: "Telegram channel",
    items: [
      "In Telegram, open @BotFather, send /newbot and follow the steps. Copy the bot token it sends.",
      "Add the bot to the company channel as an administrator that may post messages.",
      "Paste the token and the channel (@name, or the -100 number of a private channel) below.",
    ],
    source: { label: "Telegram: bots and BotFather", href: "https://core.telegram.org/bots/features#botfather" },
  },
  {
    title: "Google job page notices",
    items: [
      "Google's Indexing API is only for job posting pages, so it is used for jobs on /jobs only.",
      "In Google Cloud, turn on the Indexing API, make a service account and download a JSON key.",
      "In Search Console, add the service account's email as an Owner of the website property.",
      "Paste the whole key file below. Only the email, the private key and the token address are kept, encrypted.",
    ],
    source: { label: "Google: Indexing API quickstart", href: "https://developers.google.com/search/apis/indexing-api/v3/prereqs" },
  },
];

/**
 * Owner setup steps for each account (plain English, with the official guide for each). `oauthAccounts`: the optional
 * login accounts whose switch is on (none = the steps exactly as before).
 */
export function SocialSetupHelp({ oauthAccounts = [] }: { oauthAccounts?: readonly SocialOAuthAccount[] }) {
  const steps = [...STEPS, ...oauthAccounts.map((account) => OAUTH_STEPS[account])];
  return (
    <SectionCard title="How to connect each account" description="What the owner needs before pasting values below. Nothing is posted until an account is connected and its switch is on.">
      <div className="grid gap-6 md:grid-cols-2">
        {steps.map((step) => (
          <section key={step.title} className="space-y-2" aria-labelledby={`setup-${step.title.replace(/\s+/g, "-").toLowerCase()}`}>
            <h3 id={`setup-${step.title.replace(/\s+/g, "-").toLowerCase()}`} className="font-heading text-sm font-semibold">
              {step.title}
            </h3>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              {step.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
            <a href={step.source.href} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-teal-strong underline-offset-4 hover:underline">
              {step.source.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </section>
        ))}
      </div>
    </SectionCard>
  );
}
