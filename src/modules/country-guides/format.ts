import { WEEKDAYS, type ClockTime, type MonthDay, type Weekday } from "./facts";

/**
 * Words of the facts in the page language from the runtime's own Intl data (weekday, month, currency and country
 * names), so the guide keeps no word lists of its own. Each falls back to the code when Intl has no name.
 */

function displayName(intlLocale: string, type: "region" | "currency", code: string): string {
  try {
    return new Intl.DisplayNames([intlLocale, "en"], { type }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function regionName(countryCode: string, intlLocale: string): string {
  return displayName(intlLocale, "region", countryCode);
}

export function currencyName(code: string, intlLocale: string): string {
  return displayName(intlLocale, "currency", code);
}

/** "Saturday and Sunday" in the page language. 1 January 2024 was a Monday. */
export function weekdayList(days: readonly Weekday[], intlLocale: string): string {
  const day = new Intl.DateTimeFormat(intlLocale, { weekday: "long", timeZone: "UTC" });
  const names = days.map((d) => day.format(new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(d)))));
  return new Intl.ListFormat(intlLocale, { type: "conjunction" }).format(names);
}

export function monthDayLabel({ month, day }: MonthDay, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, month - 1, day)));
}

export function clockLabel(time: ClockTime, intlLocale: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  return new Intl.DateTimeFormat(intlLocale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1, hours ?? 0, minutes ?? 0)));
}

/** A YYYY-MM-DD date in the page language, e.g. "17 December 2026". */
export function dayLabel(isoDay: string, intlLocale: string): string {
  return new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDay}T00:00:00Z`));
}

/** Host of an official address, printed next to the link so the guide still works on paper. */
export function printedAddress(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}
