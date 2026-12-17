import type { GulfCountryCode } from "./zones";

/** A Gulf country choice, named in the page language (Intl region names). */
export type TimeCountryOption = { code: GulfCountryCode; label: string };

/** Label props of the time converter client component, built on the server from the worker-time namespace (i18n.ts). */
export type TimeConverterLabels = {
  india: string;
  clocks: {
    title: string;
    note: string;
    sameAsIndia: string;
    /** "{time} ahead of India" */
    ahead: string;
    /** "{time} behind India" */
    behind: string;
    /** "24-hour clock: {time}" */
    clock24: string;
  };
  duration: {
    /** "{hours} h" */
    hours: string;
    /** "{minutes} min" */
    minutes: string;
    /** "{hours} h {minutes} min" */
    hoursMinutes: string;
  };
  country: { legend: string; hint: string };
  convert: {
    title: string;
    intro: string;
    directionLegend: string;
    /** "India time to {country} time" */
    fromIndia: string;
    /** "{country} time to India time" */
    toIndia: string;
    time: string;
    timeHint: string;
    invalid: string;
    empty: string;
    /** "{time} in {from} is {result} in {to}" */
    result: string;
    nextDay: string;
    previousDay: string;
  };
  calls: {
    title: string;
    intro: string;
    workFrom: string;
    workUntil: string;
    /** "Time in {country}" */
    workHint: string;
    sleepFrom: string;
    sleepHint: string;
    familyFrom: string;
    familyUntil: string;
    familyHint: string;
    invalidTime: string;
    sameTimes: string;
    empty: string;
    resultsTitle: string;
    /** "{from} to {until} in {country}" */
    rangeWorker: string;
    /** "{from} to {until} in India" */
    rangeIndia: string;
    /** "About {duration}" */
    length: string;
    now: string;
    none: string;
    tip: string;
  };
};
