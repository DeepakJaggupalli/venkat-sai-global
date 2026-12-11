/**
 * The Monday email's content (pure; unit-tested in email.test.ts): plain count lines of the sections the recipient may
 * see, e.g. "New CVs: 14 (week before: 9)". Never money amounts or currencies (emails get forwarded), never names.
 */
import type { OwnerReport } from "./types";

/** Lines in one email at most (the page has everything). */
export const MAX_EMAIL_LINES = 25;

/** "Now" figures worth a line in the email (the others stay on the page). */
const NOW_IN_EMAIL = new Set(["abroad.now", "help.open_now"]);

export function emailLines(report: OwnerReport): string[] {
  const previous = report.range.columns.previous.toLowerCase();
  const lines: string[] = [];
  for (const section of report.sections) {
    for (const m of section.metrics) {
      if (m.kind === "count") lines.push(`${m.label}: ${m.current} (${previous}: ${m.previous})`);
      else if (m.kind === "now" && NOW_IN_EMAIL.has(m.key)) lines.push(`${m.label}: ${m.current}`);
    }
  }
  return lines.slice(0, MAX_EMAIL_LINES);
}

/** Template data of owner_report.weekly: { period, lines, count }. */
export function emailData(report: OwnerReport): { period: string; lines: string; count: number } {
  const lines = emailLines(report);
  return { period: report.range.label, lines: lines.join("\n"), count: lines.length };
}
