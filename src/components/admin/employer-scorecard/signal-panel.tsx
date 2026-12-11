import { Eye, Gauge, Info, OctagonAlert, type LucideIcon } from "lucide-react";

import { ActionLink } from "@/components/shared/action-link";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { TONE_STYLES } from "@/components/shared/tones";
import { cn } from "@/lib/utils";
import { employerWatchNewHref } from "@/modules/employer-watch/links";
import type { EmployerScorecard, SignalReason } from "@/modules/employer-scorecard/types";

import { RuleDetails } from "./rule-details";
import { SignalBadge } from "./signal-badge";

const LEVEL = {
  concern: { Icon: OctagonAlert, className: TONE_STYLES.danger.text, sr: "Concern: " },
  watch: { Icon: Eye, className: TONE_STYLES.warning.text, sr: "Watch: " },
  info: { Icon: Info, className: "text-muted-foreground", sr: "" },
} as const satisfies Record<SignalReason["level"], { Icon: LucideIcon; className: string; sr: string }>;

/** Every reason with its numbers, Concern first; the icon and a hidden word say which signal each one gives. */
export function SignalReasons({ reasons }: { reasons: SignalReason[] }) {
  return (
    <ul className="space-y-1.5" data-testid="scorecard-reasons">
      {reasons.map((reason) => {
        const { Icon, className, sr } = LEVEL[reason.level];
        return (
          <li key={`${reason.code}-${reason.level}`} className="flex gap-2 text-sm text-foreground">
            <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", className)} />
            <span>
              {sr ? <span className="sr-only">{sr}</span> : null}
              {reason.text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The signal of one scorecard: badge, reasons, when it was worked out, the rule, and "Add to the watch list" when the
 * signal is Watch or Concern, the employer is not flagged and the viewer may add flags (the watch list's own page
 * checks again).
 */
export function SignalPanel({ scorecard }: { scorecard: EmployerScorecard }) {
  const { signal, facts, can, organization, timeZone } = scorecard;
  const suggestFlag = can.addToWatch && !facts.watchLevel && (signal.signal === "watch" || signal.signal === "concern");
  return (
    <SectionCard id="scorecard-signal" title="Signal" icon={<Gauge />} description="A prompt to look closer, not a decision. Internal only.">
      <div className="space-y-4">
        <SignalBadge signal={signal.signal} />
        <SignalReasons reasons={signal.reasons} />
        <p className="text-xs text-muted-foreground">
          Worked out from our own records on <DateText value={scorecard.asOf} mode="datetime" timeZone={timeZone} />. Problems and late payments count from{" "}
          <DateText value={scorecard.since} timeZone={timeZone} /> ({scorecard.thresholds.lookbackMonths} months).
        </p>
        {suggestFlag ? (
          <div className="flex flex-wrap items-center gap-3">
            <ActionLink href={employerWatchNewHref({ organizationId: organization.id })} label="Add to the watch list" variant="outline" size="sm" />
            <p className="text-xs text-muted-foreground">Only the watch list can warn staff or block sending workers. The signal never does.</p>
          </div>
        ) : null}
        <RuleDetails thresholds={scorecard.thresholds} sources={scorecard.sources} canOpenSettings={can.openSettings} />
      </div>
    </SectionCard>
  );
}
