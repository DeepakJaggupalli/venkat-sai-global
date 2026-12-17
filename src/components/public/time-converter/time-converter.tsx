"use client";

import { Info, PhoneCall } from "lucide-react";
import { useEffect, useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { AnswerChoice } from "@/components/public/offer-check/answer-choice";
import { FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { goodCallTimes } from "@/modules/time-converter/calls";
import type { TimeConverterLabels, TimeCountryOption } from "@/modules/time-converter/types";
import { dayDifference, GULF_ZONES, INDIA_ZONE, minutesOf, zonedDay, zonedTimeToInstant, zoneOffsetMinutes, type GulfCountryCode } from "@/modules/time-converter/zones";

type Direction = "from_india" | "to_india";

const CARD = "space-y-5 rounded-3xl border border-border bg-white p-5 sm:p-8";
const TIME_INPUT = "h-12 max-w-[12rem] text-base";

/** The time now, refreshed at the start of each minute (never each second). */
function useMinuteClock(initialNow: number): number {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      timer = setTimeout(tick, 60_000 - (current % 60_000) + 50);
    };
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, []);
  return now;
}

function formatter(intlLocale: string, zone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(intlLocale, { ...options, timeZone: zone });
}

/** Time in the locale's own clock style, plus the 24-hour form when the locale writes a 12-hour clock. */
function ClockTime({ ms, zone, intlLocale, label24, className }: { ms: number; zone: string; intlLocale: string; label24: string; className?: string }) {
  const local = formatter(intlLocale, zone, { hour: "numeric", minute: "2-digit" });
  const twelveHour = local.resolvedOptions().hourCycle === "h12" || local.resolvedOptions().hourCycle === "h11";
  return (
    <>
      <span className={className} suppressHydrationWarning>
        {local.format(ms)}
      </span>
      {twelveHour ? (
        <span className="block text-xs text-muted-foreground" suppressHydrationWarning>
          {formatLabel(label24, { time: formatter(intlLocale, zone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms) })}
        </span>
      ) : null}
    </>
  );
}

function durationText(totalMinutes: number, labels: TimeConverterLabels["duration"]): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return formatLabel(labels.minutes, { minutes });
  return minutes ? formatLabel(labels.hoursMinutes, { hours, minutes }) : formatLabel(labels.hours, { hours });
}

/**
 * /tools/time-converter: the time now in India and each Gulf country, a converter between India time and the chosen
 * country's time, and good times to call family (the worker's free time inside the family's waking hours in India).
 * Works in the browser only; nothing is stored or sent. All times come from Intl with each place's time zone.
 */
export function TimeConverter({
  countries,
  labels,
  intlLocale,
  initialNow,
  familyFromHour,
  familyUntilHour,
}: {
  countries: readonly [TimeCountryOption, ...TimeCountryOption[]];
  labels: TimeConverterLabels;
  intlLocale: string;
  initialNow: number;
  familyFromHour: number;
  familyUntilHour: number;
}) {
  const now = useMinuteClock(initialNow);
  const [code, setCode] = useState<GulfCountryCode>(countries[0].code);
  const country = countries.find((c) => c.code === code) ?? countries[0];
  const zone = GULF_ZONES[country.code];

  return (
    <div className="space-y-8" data-testid="time-converter">
      <div className={CARD}>
        <AnswerChoice
          name="country"
          legend={labels.country.legend}
          hint={labels.country.hint}
          options={countries.map((c) => ({ value: c.code, label: c.label }))}
          value={country.code}
          onChange={setCode}
          testId="time-country"
        />
      </div>
      <Clocks now={now} countries={countries} selected={country.code} labels={labels} intlLocale={intlLocale} />
      <Converter now={now} country={country} zone={zone} labels={labels} intlLocale={intlLocale} />
      <CallPlanner now={now} country={country} zone={zone} labels={labels} intlLocale={intlLocale} familyFromHour={familyFromHour} familyUntilHour={familyUntilHour} />
    </div>
  );
}

function Clocks({ now, countries, selected, labels, intlLocale }: { now: number; countries: readonly TimeCountryOption[]; selected: GulfCountryCode; labels: TimeConverterLabels; intlLocale: string }) {
  const indiaOffset = zoneOffsetMinutes(now, INDIA_ZONE);
  const places = [{ key: "IN", label: labels.india, zone: INDIA_ZONE }, ...countries.map((c) => ({ key: c.code, label: c.label, zone: GULF_ZONES[c.code] }))];
  const weekday = (zone: string) => formatter(intlLocale, zone, { weekday: "long" }).format(now);
  const difference = (zone: string) => {
    const diff = zoneOffsetMinutes(now, zone) - indiaOffset;
    if (diff === 0) return labels.clocks.sameAsIndia;
    return formatLabel(diff > 0 ? labels.clocks.ahead : labels.clocks.behind, { time: durationText(Math.abs(diff), labels.duration) });
  };

  return (
    <section aria-labelledby="time-clocks-title" className="space-y-3" data-testid="time-clocks">
      <h2 id="time-clocks-title" className="font-heading text-xl font-semibold text-foreground">
        {labels.clocks.title}
      </h2>
      <p className="text-sm text-muted-foreground">{labels.clocks.note}</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {places.map((place) => (
          <li
            key={place.key}
            className={cn("rounded-2xl border bg-white p-4", place.key === selected || place.key === "IN" ? "border-foreground" : "border-border")}
            data-testid={`time-clock-${place.key}`}
          >
            <p className="text-sm font-semibold text-foreground">{place.label}</p>
            <p className="mt-1">
              <ClockTime ms={now} zone={place.zone} intlLocale={intlLocale} label24={labels.clocks.clock24} className="font-heading text-2xl font-semibold text-foreground tabular-nums" />
            </p>
            <p className="mt-1 text-sm text-muted-foreground" suppressHydrationWarning>
              {weekday(place.zone)}
            </p>
            {place.key === "IN" ? null : <p className="mt-1 text-sm text-foreground">{difference(place.zone)}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Converter({ now, country, zone, labels, intlLocale }: { now: number; country: TimeCountryOption; zone: string; labels: TimeConverterLabels; intlLocale: string }) {
  const [direction, setDirection] = useState<Direction>("from_india");
  const [time, setTime] = useState("");
  const minute = time.trim() ? minutesOf(time) : null;
  const invalid = Boolean(time.trim()) && minute === null;
  const from = direction === "from_india" ? { zone: INDIA_ZONE, label: labels.india } : { zone, label: country.label };
  const to = direction === "from_india" ? { zone, label: country.label } : { zone: INDIA_ZONE, label: labels.india };

  let result: { text: string; dayNote: string | null } | null = null;
  if (minute !== null) {
    const day = zonedDay(now, from.zone);
    const instant = zonedTimeToInstant(day, minute, from.zone);
    const shift = dayDifference(day, zonedDay(instant, to.zone));
    const short = (z: string) => formatter(intlLocale, z, { hour: "numeric", minute: "2-digit" }).format(instant);
    result = {
      text: formatLabel(labels.convert.result, { time: short(from.zone), from: from.label, result: short(to.zone), to: to.label }),
      dayNote: shift > 0 ? labels.convert.nextDay : shift < 0 ? labels.convert.previousDay : null,
    };
  }

  return (
    <section aria-labelledby="time-convert-title" className={CARD} data-testid="time-convert">
      <div className="space-y-1">
        <h2 id="time-convert-title" className="font-heading text-xl font-semibold text-foreground">
          {labels.convert.title}
        </h2>
        <p className="text-sm text-muted-foreground">{labels.convert.intro}</p>
      </div>
      <AnswerChoice
        name="direction"
        legend={labels.convert.directionLegend}
        options={[
          { value: "from_india", label: formatLabel(labels.convert.fromIndia, { country: country.label }) },
          { value: "to_india", label: formatLabel(labels.convert.toIndia, { country: country.label }) },
        ]}
        value={direction}
        onChange={setDirection}
        testId="time-direction"
      />
      <FormField label={labels.convert.time} name="time" hint={labels.convert.timeHint} errors={invalid ? [labels.convert.invalid] : undefined}>
        <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={TIME_INPUT} data-testid="time-convert-input" />
      </FormField>
      <div aria-live="polite" data-testid="time-convert-result">
        {result ? (
          <div className="space-y-1 rounded-xl bg-surface-subtle p-4">
            <p className="font-heading text-lg font-semibold text-foreground" suppressHydrationWarning>
              {result.text}
            </p>
            {result.dayNote ? <p className="text-sm font-medium text-foreground">{result.dayNote}</p> : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{labels.convert.empty}</p>
        )}
      </div>
    </section>
  );
}

function hourText(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function CallPlanner({
  now,
  country,
  zone,
  labels,
  intlLocale,
  familyFromHour,
  familyUntilHour,
}: {
  now: number;
  country: TimeCountryOption;
  zone: string;
  labels: TimeConverterLabels;
  intlLocale: string;
  familyFromHour: number;
  familyUntilHour: number;
}) {
  const [values, setValues] = useState({ workFrom: "", workUntil: "", sleepFrom: "", familyFrom: hourText(familyFromHour), familyUntil: hourText(familyUntilHour) });
  const l = labels.calls;
  const parsed = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim() ? minutesOf(v) : null])) as Record<keyof typeof values, number | null>;
  const errorFor = (key: keyof typeof values): string[] | undefined => (values[key].trim() && parsed[key] === null ? [l.invalidTime] : undefined);
  const sameWork = parsed.workFrom !== null && parsed.workFrom === parsed.workUntil;
  const sleepError = errorFor("sleepFrom");
  const ready = parsed.workFrom !== null && parsed.workUntil !== null && !sameWork && parsed.familyFrom !== null && parsed.familyUntil !== null && !sleepError;
  const ranges = ready
    ? goodCallTimes({ workFrom: parsed.workFrom!, workUntil: parsed.workUntil!, sleepFrom: parsed.sleepFrom, zone, familyFrom: parsed.familyFrom!, familyUntil: parsed.familyUntil!, now })
    : null;
  const short = (ms: number, z: string) => formatter(intlLocale, z, { hour: "numeric", minute: "2-digit" }).format(ms);
  const field = (key: keyof typeof values, label: string, hint: string, errors?: string[]) => (
    <FormField label={label} name={key} hint={hint} errors={errors ?? errorFor(key)} optional={key === "sleepFrom"}>
      <Input type="time" value={values[key]} onChange={(e) => setValues((current) => ({ ...current, [key]: e.target.value }))} className={TIME_INPUT} data-testid={`time-calls-${key}`} />
    </FormField>
  );
  const workHint = formatLabel(l.workHint, { country: country.label });

  return (
    <section aria-labelledby="time-calls-title" className={CARD} data-testid="time-calls">
      <div className="space-y-1">
        <h2 id="time-calls-title" className="font-heading text-xl font-semibold text-foreground">
          {l.title}
        </h2>
        <p className="text-sm text-muted-foreground">{l.intro}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("workFrom", l.workFrom, workHint)}
        {field("workUntil", l.workUntil, workHint, sameWork ? [l.sameTimes] : undefined)}
        {field("sleepFrom", l.sleepFrom, formatLabel(l.sleepHint, { country: country.label }))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("familyFrom", l.familyFrom, l.familyHint)}
        {field("familyUntil", l.familyUntil, l.familyHint)}
      </div>

      <div aria-live="polite" className="space-y-3" data-testid="time-calls-result">
        {ranges === null ? (
          <p className="text-sm text-muted-foreground">{l.empty}</p>
        ) : ranges.length === 0 ? (
          <p className="rounded-xl bg-surface-subtle p-4 text-base text-foreground" data-testid="time-calls-none">
            {l.none}
          </p>
        ) : (
          <>
            <h3 className="text-base font-semibold text-foreground">{l.resultsTitle}</h3>
            <ul className="space-y-2">
              {ranges.map((range) => (
                <li key={range.startMs} className="rounded-xl border border-border p-4" data-testid="time-calls-range">
                  <p className="font-semibold text-foreground" suppressHydrationWarning>
                    {formatLabel(l.rangeWorker, { from: short(range.startMs, zone), until: short(range.endMs, zone), country: country.label })}
                  </p>
                  <p className="text-sm text-foreground" suppressHydrationWarning>
                    {formatLabel(l.rangeIndia, { from: short(range.startMs, INDIA_ZONE), until: short(range.endMs, INDIA_ZONE) })}
                  </p>
                  <p className="text-sm text-muted-foreground">{formatLabel(l.length, { duration: durationText(range.minutes, labels.duration) })}</p>
                  {range.isNow ? (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-sm font-semibold text-success-strong">
                      <PhoneCall aria-hidden="true" className="size-4" />
                      {l.now}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {l.tip}
      </p>
    </section>
  );
}
