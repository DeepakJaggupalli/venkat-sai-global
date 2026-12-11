import Link from "next/link";

import { signalRuleText } from "@/modules/employer-scorecard/rules";
import type { ScorecardSources, ScorecardThresholds } from "@/modules/employer-scorecard/types";

function RuleList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="font-medium">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "How the signal is worked out", folded away: the whole rule with the current limits, built by the same function the
 * signal uses, with the records read and any switched-off source named, so Good never reads as "no records at all".
 * Settings, Recruitment holds the limits (settings.view links there).
 */
export function RuleDetails({ thresholds, sources, canOpenSettings }: { thresholds: ScorecardThresholds; sources: ScorecardSources; canOpenSettings: boolean }) {
  const rule = signalRuleText(thresholds, sources);
  return (
    <details className="rounded-lg border border-border bg-card p-4" data-testid="scorecard-rule">
      <summary className="cursor-pointer text-sm font-medium text-foreground">How the signal is worked out</summary>
      <div className="mt-3 space-y-3 text-sm text-foreground">
        <p>The signal is a prompt to look closer, not a decision. It never blocks anything and never flags an employer by itself: only Do not send on the employer watch list blocks.</p>
        <p>{rule.recordsRead}</p>
        {rule.recordsOff ? <p className="font-medium">{rule.recordsOff}</p> : null}
        <RuleList title="Concern, when any of these is true:" items={rule.concern} />
        <RuleList title="Watch, when any of these is true:" items={rule.watch} />
        <p>{rule.good}</p>
        <p>{rule.noHistory}</p>
        {rule.problemDefinition.length ? <RuleList title="A worker with a problem:" items={rule.problemDefinition} /> : null}
        <p className="text-muted-foreground">{rule.infoOnly}</p>
        <p className="text-muted-foreground">
          {canOpenSettings ? (
            <Link href="/admin/settings#group-recruitment" className="font-medium text-foreground underline underline-offset-4">
              Change the limits in Settings, Recruitment
            </Link>
          ) : (
            "The limits are set in Settings, Recruitment."
          )}
        </p>
      </div>
    </details>
  );
}
