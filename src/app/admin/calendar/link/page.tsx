import type { Metadata } from "next";

import { FeedLinkPanel } from "@/components/admin/office-calendar/feed-link-panel";
import { FeedLinksAdmin } from "@/components/admin/office-calendar/feed-links-admin";
import { Notice } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { getOwnFeed, knownTypes, listActiveFeeds, viewerZone } from "@/modules/office-calendar/queries";
import { CALENDAR_FEED_TYPES, CALENDAR_TYPE_LABELS, OFFICE_CALENDAR_PATH, visibleTypes } from "@/modules/office-calendar/rules";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Calendar link" };

const APPS = [
  {
    name: "Google Calendar (on a computer)",
    steps: "Open Other calendars, press +, choose From URL and paste the link. Google refreshes it on its own schedule, sometimes only once a day.",
  },
  { name: "Outlook", steps: "Choose Add calendar, then Subscribe from web, and paste the link." },
  {
    name: "iPhone",
    steps:
      "Press Open in calendar app on the phone. Or go to Settings, Calendar (Settings, Apps, Calendar on newer iPhones), Calendar Accounts, Add Account, Other, Add Subscribed Calendar, and paste the link.",
  },
];

/**
 * The staff member's private calendar link for Google Calendar, Outlook or an iPhone (reference codes and kinds of
 * dates only), and for users.security holders every link in use with a Stop button.
 */
export default async function CalendarLinkPage() {
  await requireFeature("ops.office_calendar", "ops.office_calendar_feed");
  const ctx = await requireStaff();
  const canSeeAll = staffCan(ctx, "users.security");
  const [feed, enabled, active] = await Promise.all([getOwnFeed(ctx), enabledFeatures(), canSeeAll ? listActiveFeeds(ctx) : null]);
  const zone = viewerZone(ctx);
  const options = knownTypes(visibleTypes(ctx.permissions, enabled), CALENDAR_FEED_TYPES).map((t) => ({ value: t, label: CALENDAR_TYPE_LABELS[t] }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar link"
        description="See office dates in the calendar app you already use. The link only carries dates from lists your role can open."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Office calendar", href: OFFICE_CALENDAR_PATH }, { label: "Calendar link" }]}
      />
      <Notice tone="info" title="Keep the link to yourself">
        The link shows reference codes and kinds of dates only, never names or phone numbers. Anyone who has the link can see those dates, so do not share it. If someone else may have it,
        press New link.
      </Notice>
      <FeedLinkPanel feed={feed} options={options} timeZone={zone} />
      <SectionCard title="Add it to your calendar app">
        <ul className="space-y-3 text-sm">
          {APPS.map((app) => (
            <li key={app.name}>
              <p className="font-medium">{app.name}</p>
              <p className="text-muted-foreground">{app.steps}</p>
            </li>
          ))}
        </ul>
      </SectionCard>
      {active ? <FeedLinksAdmin rows={active} timeZone={zone} /> : null}
    </div>
  );
}
