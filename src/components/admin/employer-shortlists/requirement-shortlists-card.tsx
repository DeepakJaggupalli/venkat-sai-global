import Link from "next/link";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { RelativeTime } from "@/components/shared/relative-time";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { RequirementStatus } from "@/db/schema/operations";
import { env } from "@/lib/env";
import { createShortlistAction } from "@/modules/employer-shortlists/actions";
import {
  CLOSED_REQUIREMENT_STATUSES,
  DECISION_LABELS,
  DECISION_TONE,
  LINK_STATE_LABELS,
  LINK_STATE_TONE,
  MANAGE_PERMISSIONS,
  NO_CONTACT_HINT,
  SHORTLIST_FEATURE,
  SHORTLIST_LIMITS,
  VIEW_PERMISSIONS,
} from "@/modules/employer-shortlists/constants";
import { listShortlistsForRequirement, type ShortlistCardRow } from "@/modules/employer-shortlists/queries";
import { answerSummaryText, cardTitle } from "@/modules/employer-shortlists/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

export const builderHref = (requirementId: string, shortlistId: string) => `/admin/requirements/${requirementId}/shortlists/${shortlistId}`;

/**
 * The Shortlists card on /admin/requirements/[id]: each private employer link with its state, answer counts and every
 * person's answer. requirements.view sees codes and counts; names need candidates.view; recruitment.manage creates.
 * Renders nothing while ops.employer_shortlists is off.
 */
export async function RequirementShortlistsCard({ ctx, requirement }: { ctx: StaffContext; requirement: { id: string; status: RequirementStatus } }) {
  if (!(await featureOn(SHORTLIST_FEATURE)) || !staffCan(ctx, "requirements.view")) return null;
  const rows = await listShortlistsForRequirement(ctx, requirement);
  const canOpen = staffCan(ctx, [...VIEW_PERMISSIONS]);
  const canCreate = staffCan(ctx, [...MANAGE_PERMISSIONS]) && !CLOSED_REQUIREMENT_STATUSES.includes(requirement.status);
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;

  return (
    <SectionCard
      title={`Shortlists for the employer (${rows.length})`}
      description="Private links that show the employer the people you chose. The employer answers Interview, Maybe or Not suitable for each one."
      action={
        canCreate ? (
          <ActionDialog
            title="New shortlist"
            description="Name the batch the employer will see, then add people on the next page."
            trigger={
              <Button size="sm" variant="outline" data-testid="shortlist-new">
                New shortlist
              </Button>
            }
          >
            <ActionForm
              action={createShortlistAction}
              hidden={{ requirementId: requirement.id }}
              fields={[
                { name: "title", label: "Name the employer sees", required: true, placeholder: "e.g. TIG welders, first batch", hint: `Up to ${SHORTLIST_LIMITS.title} characters` },
                { name: "messageToEmployer", label: "Message to the employer", kind: "textarea", optional: true, rows: 3, hint: NO_CONTACT_HINT },
              ]}
              submitLabel="Create shortlist"
              successHref={builderHref(requirement.id, "{id}")}
              testId="shortlist-new-form"
            />
          </ActionDialog>
        ) : undefined
      }
    >
      {rows.length ? (
        <ul className="divide-y divide-border" data-testid="shortlist-rows">
          {rows.map((row) => (
            <ShortlistRow key={row.id} row={row} href={canOpen ? builderHref(requirement.id, row.id) : null} timeZone={timeZone} />
          ))}
        </ul>
      ) : (
        <EmptyState
          size="sm"
          title="No shortlists yet"
          description={canCreate ? "Make a shortlist, add people from the CV matches, confirm that each one agreed, then send the employer the private link." : "Staff who manage recruitment make shortlists here."}
        />
      )}
    </SectionCard>
  );
}

function ShortlistRow({ row, href, timeZone }: { row: ShortlistCardRow; href: string | null; timeZone: string }) {
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-foreground">
            {href ? (
              <Link href={href} className="text-teal-strong underline underline-offset-4">
                {row.title}
              </Link>
            ) : (
              row.title
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.code}
            {row.state === "open" && row.expiresAt ? (
              <>
                {" "}
                · works until <DateText value={row.expiresAt} timeZone={timeZone} />
              </>
            ) : null}
            {row.lastOpenedAt ? (
              <>
                {" "}
                · opened <RelativeTime value={row.lastOpenedAt} />
              </>
            ) : null}
          </p>
        </div>
        <StatusBadge size="sm" tone={LINK_STATE_TONE[row.state]} srPrefix="Link:">
          {LINK_STATE_LABELS[row.state]}
        </StatusBadge>
      </div>
      {row.people.length ? (
        <>
          <p className="text-sm text-foreground" data-testid="shortlist-counts">
            {answerSummaryText(row.summary)}
          </p>
          <ul className="flex flex-wrap gap-1.5" aria-label={`Answers on ${row.title}`}>
            {row.people.map((p) => (
              <li key={p.number}>
                <StatusBadge size="sm" tone={p.decision ? DECISION_TONE[p.decision] : "neutral"}>
                  {cardTitle(p.number, p.name)}: {p.decision ? DECISION_LABELS[p.decision] : p.consented ? "Not answered" : "Agreement not confirmed"}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No people added yet.</p>
      )}
    </li>
  );
}
