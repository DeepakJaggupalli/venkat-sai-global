import { SectionCard } from "@/components/shared/section-card";

type Step = { title: string; items: string[]; source: { label: string; href: string } };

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

/** Owner setup steps for each account (plain English, with the official guide for each). */
export function SocialSetupHelp() {
  return (
    <SectionCard title="How to connect each account" description="What the owner needs before pasting values below. Nothing is posted until an account is connected and its switch is on.">
      <div className="grid gap-6 md:grid-cols-2">
        {STEPS.map((step) => (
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
