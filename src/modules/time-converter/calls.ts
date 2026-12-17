import { INDIA_ZONE, timeOf, zonedDay, zonedParts, zonedTimeToInstant } from "./zones";

/**
 * Good times to call family (client-safe, pure): the hours of a worker's day that are free (after work, before sleep)
 * and fall in the family's waking hours in India. Worked out in 15-minute steps over the worker's whole day, so a
 * shift or a sleep time that crosses midnight, and the time difference between the two places, need no special case.
 * Nothing is stored.
 */

const STEP_MINUTES = 15;
const STEPS_PER_DAY = (24 * 60) / STEP_MINUTES;
const DAY_MS = 86_400_000;

export type CallPlanInput = {
  /** Work starts / ends, minutes after midnight in the worker's zone. Equal = no work hours. */
  workFrom: number;
  workUntil: number;
  /** Bedtime in the worker's zone (minutes after midnight). Given: free time runs only from the end of work until then. */
  sleepFrom?: number | null;
  /** The worker's IANA zone. */
  zone: string;
  /** Family awake from / until, minutes after midnight, India time. Equal = all day. */
  familyFrom: number;
  familyUntil: number;
  now: Date | number;
};

export type CallRange = {
  startMs: number;
  endMs: number;
  minutes: number;
  /** "HH:MM" 24-hour in each place. */
  worker: { from: string; until: string };
  india: { from: string; until: string };
  /** The range includes the given `now`. */
  isNow: boolean;
};

/** m in [from, until), crossing midnight when from > until. Equal = empty. */
function inWindow(m: number, from: number, until: number): boolean {
  if (from === until) return false;
  return from < until ? m >= from && m < until : m >= from || m < until;
}

function minuteIn(instant: number, zone: string): number {
  const p = zonedParts(instant, zone);
  return p.hour * 60 + p.minute;
}

function hhmm(instant: number, zone: string): string {
  return timeOf(minuteIn(instant, zone));
}

export function goodCallTimes(input: CallPlanInput): CallRange[] {
  const now = typeof input.now === "number" ? input.now : input.now.getTime();
  const dayStart = zonedTimeToInstant(zonedDay(now, input.zone), 0, input.zone);
  const ok: boolean[] = [];
  for (let i = 0; i < STEPS_PER_DAY; i++) {
    const instant = dayStart + i * STEP_MINUTES * 60_000;
    const worker = minuteIn(instant, input.zone);
    const india = minuteIn(instant, INDIA_ZONE);
    const working = inWindow(worker, input.workFrom, input.workUntil);
    const pastBedtime = input.sleepFrom != null && !inWindow(worker, input.workUntil, input.sleepFrom);
    const familyAwake = input.familyFrom === input.familyUntil || inWindow(india, input.familyFrom, input.familyUntil);
    ok.push(!working && !pastBedtime && familyAwake);
  }

  const spans: { from: number; to: number }[] = [];
  for (let i = 0; i < STEPS_PER_DAY; i++) {
    if (!ok[i]) continue;
    const last = spans.at(-1);
    if (last && last.to === i) last.to = i + 1;
    else spans.push({ from: i, to: i + 1 });
  }
  // A span that runs past the worker's midnight is one span: the end of today joined to the start of tomorrow.
  const first = spans[0];
  const last = spans.at(-1);
  if (first && last && spans.length > 1 && first.from === 0 && last.to === STEPS_PER_DAY) {
    spans.shift();
    last.to = STEPS_PER_DAY + first.to;
  }

  return spans.map(({ from, to }) => {
    const startMs = dayStart + from * STEP_MINUTES * 60_000;
    const endMs = dayStart + to * STEP_MINUTES * 60_000;
    const isNow = (now >= startMs && now < endMs) || (now >= startMs - DAY_MS && now < endMs - DAY_MS);
    return {
      startMs,
      endMs,
      minutes: (to - from) * STEP_MINUTES,
      worker: { from: hhmm(startMs, input.zone), until: hhmm(endMs, input.zone) },
      india: { from: hhmm(startMs, INDIA_ZONE), until: hhmm(endMs, INDIA_ZONE) },
      isNow,
    };
  });
}
