import { addMonthsIso, PASSPORT_WARNING_MONTHS } from "../../_lib/dashboard";

export type PassportCheck = "unknown" | "expired" | "short" | "ok";

/**
 * Is the passport valid for long enough? The expiry is self-declared (profile or CV form), so this is a prompt to talk
 * to us, never a verdict. "short": it ends before six months after the travel date (today when there is no travel date
 * yet or it has passed), which is what employers usually ask for (the same rule as the home documents card).
 */
export function passportCheck(input: { expiry: string | null | undefined; travelDate: string | null | undefined; today: string }): PassportCheck {
  if (!input.expiry) return "unknown";
  if (input.expiry < input.today) return "expired";
  const from = input.travelDate && input.travelDate > input.today ? input.travelDate : input.today;
  return input.expiry < addMonthsIso(from, PASSPORT_WARNING_MONTHS) ? "short" : "ok";
}
