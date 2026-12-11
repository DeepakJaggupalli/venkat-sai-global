import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { stopStaffCalendarLinkAction } from "@/modules/office-calendar/actions";
import { CALENDAR_TYPE_LABELS } from "@/modules/office-calendar/rules";
import type { FeedAdminRow } from "@/modules/office-calendar/types";

/**
 * Working calendar links of every staff member (users.security only; the page checks the permission and the query
 * checks it again). Stop ends a link at once; the staff member sees who stopped it on their link page.
 */
export function FeedLinksAdmin({ rows, timeZone }: { rows: FeedAdminRow[]; timeZone: string }) {
  return (
    <SectionCard title="Calendar links in use" description="Every working calendar link. Stop one when someone leaves, loses a phone or should no longer get office dates." flush>
      <div data-testid="feed-links-admin">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Staff member
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Kinds of dates
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Made
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Last read
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Works until
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={row.feedId} data-testid="feed-admin-row">
                    <td className="px-4 py-2 font-medium">{row.name}</td>
                    <td className="px-4 py-2">
                      {row.types.length} {row.types.length === 1 ? "kind" : "kinds"}
                      <span className="block text-xs text-muted-foreground">{row.types.map((t) => CALENDAR_TYPE_LABELS[t]).join(", ")}</span>
                    </td>
                    <td className="px-4 py-2">
                      <DateText value={row.madeAt} timeZone={timeZone} />
                    </td>
                    <td className="px-4 py-2">{row.lastReadAt ? <DateText value={row.lastReadAt} mode="datetime" timeZone={timeZone} /> : "Not yet"}</td>
                    <td className="px-4 py-2">
                      <DateText value={row.worksUntil} timeZone={timeZone} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <ActionButton
                        action={stopStaffCalendarLinkAction.bind(null, { feedId: row.feedId })}
                        variant="ghost"
                        testId="feed-admin-stop"
                        confirm={{ title: `Stop the calendar link of ${row.name}?`, description: "Their calendar app stops getting office dates at once. They can make a new link while their role allows it.", confirmLabel: "Stop", destructive: true }}
                      >
                        Stop<span className="sr-only"> the link of {row.name}</span>
                      </ActionButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Nobody has a calendar link." description="Staff make their own link on this page." variant="plain" size="sm" />
        )}
      </div>
    </SectionCard>
  );
}
