import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  deleteShortlistAction,
  emailShortlistLinkAction,
  extendShortlistFormAction,
  shareShortlistFormAction,
  shortlistLinkAction,
  stopShortlistAction,
} from "@/modules/employer-shortlists/actions";
import {
  DELIVERING_STATUSES,
  DETAIL_LEVEL_LABELS,
  DETAIL_LEVEL_PHRASES,
  LINK_DAY_OPTIONS,
  LINK_DAYS,
  LINK_MAX_DAYS,
  LINK_STATE_LABELS,
  LINK_STATE_TONE,
} from "@/modules/employer-shortlists/constants";
import type { ShortlistDetail } from "@/modules/employer-shortlists/queries";
import { effectiveDetailLevel, trustText } from "@/modules/employer-shortlists/rules";

type Props = {
  detail: ShortlistDetail;
  /** recruitment.manage, and the requirement is not closed. */
  canEdit: boolean;
  timeZone: string;
};

const dayOptions = LINK_DAY_OPTIONS.map((d) => ({ value: String(d), label: `${d} days` }));
const defaultDayOption = (days: number) => String((LINK_DAY_OPTIONS as readonly number[]).includes(days) ? days : LINK_DAYS.default);

/**
 * The link of one shortlist: its state and what the employer sees, then (recruitment.manage) Share or Share again,
 * Copy link and Send on WhatsApp, Email link, Extend, Stop and Delete draft. Share again makes a new link and stops the
 * old one; Extend keeps the same link. Copy, Email and Extend need a requirement in delivery (as the services do).
 */
export function SharePanel({ detail, canEdit, timeZone }: Props) {
  const { shortlist: s, state, trust, problems, requirement } = detail;
  const shown = effectiveDetailLevel(s.detailLevel, trust.trusted);
  const shared = s.linkVersion > 0 && s.status !== "draft";
  const delivering = DELIVERING_STATUSES.includes(requirement.status);

  return (
    <div className="space-y-4" data-testid="shortlist-share">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={LINK_STATE_TONE[state]} srPrefix="Link:">
          {LINK_STATE_LABELS[state]}
        </StatusBadge>
        {shared ? <span className="text-sm text-muted-foreground">Shows {DETAIL_LEVEL_PHRASES[shown]}</span> : null}
      </div>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {s.expiresAt && shared ? (
          <Row term={state === "expired" ? "Stopped working" : "Works until"}>
            <DateText value={s.expiresAt} mode="datetime" timeZone={timeZone} />
          </Row>
        ) : null}
        {s.sharedAt ? (
          <Row term="Shared">
            <RelativeTime value={s.sharedAt} />
            {detail.sharedByName ? ` by ${detail.sharedByName}` : null}
          </Row>
        ) : null}
        {s.stoppedAt && s.status === "stopped" ? (
          <Row term="Stopped">
            <RelativeTime value={s.stoppedAt} />
          </Row>
        ) : null}
        <Row term="Last opened (approximate)">{s.lastOpenedAt ? <RelativeTime value={s.lastOpenedAt} /> : "Not yet"}</Row>
        <Row term="Last answers">
          {s.lastAnsweredAt ? (
            <>
              <RelativeTime value={s.lastAnsweredAt} />
              {s.respondentName ? ` by ${s.respondentName}${s.respondentRole ? ` (${s.respondentRole})` : ""}` : null}
            </>
          ) : (
            "Not yet"
          )}
        </Row>
      </dl>

      {s.detailLevel === "full" && !trust.trusted ? (
        <Callout tone="warning" title="The employer sees initials for now">
          {trustText(trust)}
        </Callout>
      ) : null}

      {state === "closed" ? <p className="text-sm text-muted-foreground">The requirement is closed, so the link no longer works.</p> : null}

      {canEdit && state !== "closed" ? (
        <div className="space-y-3">
          {problems.length ? (
            <Callout tone="warning" title={shared ? "Before you share again" : "Before you share"}>
              <ul className="list-disc space-y-1 pl-5">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Callout>
          ) : null}
          {state === "open" && delivering ? (
            <CopyLinkButton
              action={shortlistLinkAction.bind(null, { id: s.id })}
              label="Copy link"
              whatsappPhone={requirement.contactPhone}
              whatsappMessage={`Hello, here are the candidates for ${requirement.title} (reference ${s.code}):`}
              testId="shortlist-link"
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {problems.length ? null : <ShareDialog detail={detail} again={shared} />}
            {state === "open" && delivering && requirement.contactEmail ? (
              <ActionButton
                action={emailShortlistLinkAction.bind(null, { id: s.id })}
                variant="outline"
                size="sm"
                testId="shortlist-email"
                confirm={{ title: "Email the link?", description: `Venkat Sai emails the link to ${requirement.contactName || requirement.contactEmail} (${requirement.contactEmail}).`, confirmLabel: "Send email" }}
              >
                Email link
              </ActionButton>
            ) : null}
            {delivering && (state === "open" || state === "expired") ? <ExtendDialog id={s.id} defaultDays={detail.defaultDays} /> : null}
            {s.status === "shared" ? (
              <ActionButton
                action={stopShortlistAction.bind(null, { id: s.id })}
                variant="ghost"
                size="sm"
                testId="shortlist-stop"
                confirm={{ title: "Stop this link?", description: "Every copy of the link and its PDFs stop working at once. Share again for a new link.", confirmLabel: "Stop link", destructive: true }}
              >
                Stop link
              </ActionButton>
            ) : null}
            {s.status === "draft" && s.linkVersion === 0 ? (
              <ActionButton
                action={deleteShortlistAction.bind(null, { id: s.id })}
                variant="ghost"
                size="sm"
                testId="shortlist-delete"
                confirm={{ title: "Delete this draft?", description: "The shortlist and its CV copies are deleted. It was never shared.", confirmLabel: "Delete draft", destructive: true }}
              >
                Delete draft
              </ActionButton>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}

function ShareDialog({ detail, again }: { detail: ShortlistDetail; again: boolean }) {
  const { shortlist: s, trust } = detail;
  const label = again ? "Share again" : "Share link";
  return (
    <ActionDialog
      title={again ? "Share again with a new link" : "Share with the employer"}
      description={again ? "A new link is made. The old link and its PDFs stop working at once." : "You get a private link to send on WhatsApp or by email. The employer does not need an account."}
      trigger={
        <Button size="sm" variant={again ? "outline" : "default"} data-testid="shortlist-share-open">
          {label}
        </Button>
      }
    >
      <ActionForm
        action={shareShortlistFormAction}
        hidden={{ id: s.id }}
        fields={[
          { name: "days", label: "The link works for", kind: "select", required: true, options: dayOptions, defaultValue: defaultDayOption(detail.defaultDays), hint: `You can extend it later, up to ${LINK_MAX_DAYS} days in all.` },
          {
            name: "detailLevel",
            label: "The employer sees",
            kind: "select",
            required: true,
            options: [
              { value: "initials", label: DETAIL_LEVEL_LABELS.initials },
              { value: "full", label: DETAIL_LEVEL_LABELS.full, disabled: !trust.trusted },
            ],
            defaultValue: effectiveDetailLevel(s.detailLevel, trust.trusted),
            hint: trustText(trust),
          },
        ]}
        submitLabel={label}
        testId="shortlist-share-form"
      />
    </ActionDialog>
  );
}

function ExtendDialog({ id, defaultDays }: { id: string; defaultDays: number }) {
  return (
    <ActionDialog
      title="Extend the link"
      description={`The same link keeps working longer, up to ${LINK_MAX_DAYS} days after it was made. Use Share again after that.`}
      trigger={
        <Button size="sm" variant="outline" data-testid="shortlist-extend">
          Extend
        </Button>
      }
    >
      <ActionForm
        action={extendShortlistFormAction}
        hidden={{ id }}
        fields={[{ name: "days", label: "Add", kind: "select", required: true, options: dayOptions, defaultValue: defaultDayOption(defaultDays) }]}
        submitLabel="Extend link"
        testId="shortlist-extend-form"
      />
    </ActionDialog>
  );
}
