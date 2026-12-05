import { Callout } from "@/components/shared/callout";
import { RETURNING_PATH } from "@/modules/returning-workers/rules";

/**
 * On the matches page: how many matched people are returning workers available now. They worked with us before and
 * are listed first within the same score. Nothing for 0 (and the count is 0 while the switch is off).
 */
export function ReturningMatchesCallout({ count, canOpenList }: { count: number; canOpenList: boolean }) {
  if (count <= 0) return null;
  return (
    <Callout
      tone="success"
      title={`${count} returning ${count === 1 ? "worker matches" : "workers match"}`}
      action={canOpenList ? { label: "Open returning workers", href: RETURNING_PATH } : undefined}
    >
      <span data-testid="returning-matches-callout">They worked with us before and are back looking for work. They are shown first within the same score, with a Back badge.</span>
    </Callout>
  );
}
