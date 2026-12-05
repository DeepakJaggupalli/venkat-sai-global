import { DateText } from "@/components/shared/date-text";
import type { WorkHistory as History } from "@/modules/returning-workers/queries";
import { ASSESSMENT_RESULT_LABELS, placementsText } from "@/modules/returning-workers/rules";

/**
 * The worker's history from our own records (staff only): placements with this number, answered employer feedback,
 * safety check-in answers and Venkat Sai assessments (only with recruitment.assessments). Never a certification.
 */
export function WorkHistory({ history }: { history: History }) {
  const { checkins } = history;
  return (
    <div className="space-y-1 rounded-lg bg-surface-subtle p-3 text-sm" data-testid="return-history">
      <p className="font-medium text-foreground">{placementsText(history.placements)}</p>
      {history.feedback.length ? (
        <ul className="space-y-0.5">
          {history.feedback.map((f) => (
            <li key={f.cvCode}>
              Employer feedback ({f.cvCode}): quality {f.workQuality ?? "–"}/5 · conduct {f.conduct ?? "–"}/5 ·{" "}
              <span className={f.wouldRehire === false ? "font-semibold text-warning-strong" : "text-success-strong"}>{f.wouldRehire === false ? "would not hire again" : "would hire again"}</span>
              {f.answeredAt ? (
                <span className="text-muted-foreground">
                  {" "}
                  · <DateText value={f.answeredAt} />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No employer feedback yet</p>
      )}
      <p className={checkins.problems ? "font-medium text-warning-strong" : "text-muted-foreground"}>
        {checkins.answered ? `Safety check-ins answered: ${checkins.answered} · problems reported: ${checkins.problems}` : "No safety check-in answers"}
      </p>
      {history.assessments === null ? (
        <p className="text-muted-foreground">Trade tests need the assessments permission</p>
      ) : history.assessments.length ? (
        <ul className="space-y-0.5">
          {history.assessments.map((a) => (
            <li key={a.code}>
              Venkat Sai assessment: {[a.trade, [a.process, a.position].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
              {a.standardReference ? ` (${a.standardReference})` : ""}: {ASSESSMENT_RESULT_LABELS[a.result]}
              <span className="text-muted-foreground">
                {a.completedAt ? (
                  <>
                    {" "}
                    · <DateText value={a.completedAt} />
                  </>
                ) : null}{" "}
                · account {a.accountName}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No Venkat Sai assessment on a linked account</p>
      )}
    </div>
  );
}
