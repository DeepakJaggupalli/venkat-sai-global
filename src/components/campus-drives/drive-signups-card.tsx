import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { OrgContext } from "@/modules/identity/authz";
import { SIGNUP_STATUS } from "@/modules/campus-drives/labels";
import { getInstitutionDriveSignups } from "@/modules/campus-drives/queries";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * On the institution's own drive page: how many students signed up by the Venkat Sai link and, once the office shares
 * the results (ops.campus_drive_results), the result of each student who agreed. Never phone numbers. Nothing while
 * ops.campus_drives is off or the drive has no link sign-ups and no shared results.
 */
export async function DriveSignupsCard({ ctx, driveId }: { ctx: OrgContext; driveId: string }) {
  if (!(await featureOn("ops.campus_drives"))) return null;
  const data = await getInstitutionDriveSignups(ctx, driveId);
  if (!data || (!data.count && !data.results)) return null;
  return (
    <SectionCard
      title="Students who signed up by link"
      description={`${data.count} student(s) signed up from the Venkat Sai sign-up link. Results show only for students who agreed to share them with you.`}
      flush={Boolean(data.results)}
    >
      {data.results ? (
        <DataTable
          caption="Results shared by Venkat Sai"
          rows={data.results}
          getRowId={(r) => r.id}
          columns={[
            {
              id: "name",
              header: "Student",
              primary: true,
              cell: (r) => (
                <span className="block min-w-0">
                  <span className="block font-medium text-foreground">{r.fullName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[r.tradeLabel, r.course].filter(Boolean).join(" · ")}</span>
                </span>
              ),
            },
            {
              id: "result",
              header: "Result",
              cell: (r) => (
                <StatusBadge tone={SIGNUP_STATUS[r.status].tone} size="sm">
                  {SIGNUP_STATUS[r.status].label}
                </StatusBadge>
              ),
            },
            { id: "note", header: "Note", hideOnMobile: true, cell: (r) => r.resultNote ?? "" },
          ]}
          footer={
            data.sharedAt ? (
              <p className="px-4 py-3 text-xs text-muted-foreground">
                Shared on <DateText value={data.sharedAt} timeZone={ctx.user.timezone ?? undefined} />
              </p>
            ) : null
          }
          empty={
            <div className="p-5">
              <EmptyState size="sm" variant="plain" title="No results to show" description="None of the students who signed up agreed to share their result with you." />
            </div>
          }
        />
      ) : (
        <p className="text-sm text-muted-foreground">Venkat Sai shares the results after the drive.</p>
      )}
    </SectionCard>
  );
}
