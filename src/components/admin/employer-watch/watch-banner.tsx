import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { allowAction } from "@/modules/employer-watch/actions";
import { WATCH_LEVEL_LABELS, WATCH_REASON_LABELS, WATCH_SUBJECT_NOUNS } from "@/modules/employer-watch/constants";
import { employerWatchCardHref, employerWatchListHref } from "@/modules/employer-watch/links";
import { watchForTarget, type WatchTarget } from "@/modules/employer-watch/queries";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

const INTERNAL = "Internal: never tell the employer, partners or workers about the watch list.";
/** What a requirement allowance covers (the guard in createApplicationInTx honours it; worker steps do not). */
const REQUIREMENT_ALLOW_HINT = "This also lets your team add workers to its jobs. Each worker still needs their own allowance before an interview, offer or travel.";

/**
 * Warning wherever staff could send workers to an employer on the watch list (staff only, switch on). Shows each active
 * flag's level, reason, date and who added it, never the details. With a subject (requirement, worker or CV) it says
 * whether the step is blocked, and managers (orgs.manage) can allow it here with a reason.
 */
export async function EmployerWatchBanner({ target }: { target: WatchTarget }) {
  const ctx = await getStaffContext();
  if (!ctx || !(await featureOn("ops.employer_watch"))) return null;
  const watch = await watchForTarget(ctx, target);
  if (!watch) return null;
  const canOpenCard = staffCan(ctx, "orgs.view");
  const canOpenList = staffCan(ctx, ["orgs.view", "candidates.manage"], "any");

  if (watch.kind === "possible_match") {
    return (
      <div data-testid="employer-watch-banner">
        <Callout tone="warning" title="Possible match on the employer watch list">
          <p>
            “{watch.typedName}” looks like{" "}
            {watch.matches.map((m, i) => (
              <span key={m.id}>
                {i ? ", " : null}
                {canOpenCard ? <Link href={employerWatchCardHref(m.id)}>{m.name}</Link> : m.name} ({WATCH_LEVEL_LABELS[m.level]})
              </span>
            ))}
            . Check that it is not the same employer before sending workers.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{INTERNAL}</p>
        </Callout>
      </div>
    );
  }

  const { organization, subject } = watch;
  const doNotSend = watch.level === "do_not_send";
  const noun = subject ? WATCH_SUBJECT_NOUNS[subject.kind] : null;
  const link = canOpenCard ? { href: employerWatchCardHref(organization.id), label: "See the details on the employer page" } : canOpenList ? { href: employerWatchListHref(), label: "Open the watch list" } : null;

  return (
    <div data-testid="employer-watch-banner">
      <Callout tone={doNotSend ? "danger" : "warning"} title={doNotSend ? `Do not send workers to ${organization.name}` : `${organization.name} is on the watch list`}>
        <ul className="space-y-0.5">
          {watch.flags.map((f) => (
            <li key={f.id}>
              {WATCH_LEVEL_LABELS[f.level]} · {WATCH_REASON_LABELS[f.reason]} · since <DateText value={f.createdAt} /> · added by {f.flaggedByName ?? "a former team member"}
            </li>
          ))}
        </ul>
        {doNotSend && subject && noun ? (
          watch.blocked ? (
            <div className="mt-2 space-y-2">
              <p className="font-medium">Moving {noun} forward is blocked until the flag is cleared or {noun} is allowed.</p>
              {staffCan(ctx, "orgs.manage") ? (
                <details>
                  <summary className="cursor-pointer font-medium text-foreground">Allow {noun}</summary>
                  <div className="mt-3 max-w-xl">
                    <ActionForm
                      action={allowAction}
                      hidden={{ organizationId: organization.id, subject: subject.kind, subjectId: subject.id }}
                      fields={[
                        { name: "reason", label: "Why it is safe to go ahead", kind: "textarea", required: true, rows: 2, hint: subject.kind === "requirement" ? REQUIREMENT_ALLOW_HINT : undefined },
                      ]}
                      submitLabel={`Allow ${noun}`}
                      testId="employer-watch-allow"
                    />
                  </div>
                </details>
              ) : (
                <p>Someone who can manage employers can allow {noun} with a reason.</p>
              )}
            </div>
          ) : watch.allowance ? (
            <div className="mt-2 space-y-1">
              <p>
                Allowed for {noun} by {watch.allowance.allowedByName ?? "a former team member"} on <DateText value={watch.allowance.createdAt} />: {watch.allowance.reason}
              </p>
              {subject.kind === "requirement" ? <p>{REQUIREMENT_ALLOW_HINT}</p> : null}
            </div>
          ) : null
        ) : doNotSend ? (
          <p className="mt-2">Staff steps that move workers forward for this employer are blocked, unless a manager allows a worker or requirement.</p>
        ) : (
          <p className="mt-2">Take extra care before sending workers to this employer.</p>
        )}
        {link ? (
          <p className="mt-2">
            <Link href={link.href}>{link.label}</Link>
          </p>
        ) : null}
        <p className="mt-1 text-xs text-muted-foreground">{INTERNAL}</p>
      </Callout>
    </div>
  );
}
