/**
 * Icon and tone of each kind of date (client-safe). The words carry the meaning; the tone is only a left border and
 * an icon tint, never the only signal.
 */
import { CalendarClock, CalendarOff, ClipboardCheck, DoorClosed, GraduationCap, HardHat, IdCard, ListTodo, Megaphone, Plane, PlaneLanding, Siren, type LucideIcon } from "lucide-react";

import type { Tone } from "@/components/shared/tones";
import type { CalendarType } from "@/modules/office-calendar/types";

export const TYPE_ICONS: Record<CalendarType, LucideIcon> = {
  interview: CalendarClock,
  trade_test: ClipboardCheck,
  training: GraduationCap,
  travel: Plane,
  requirement: HardHat,
  contract_end: PlaneLanding,
  passport: IdCard,
  help_request: Siren,
  follow_up: ListTodo,
  event: Megaphone,
  staff_leave: CalendarOff,
  office_holiday: DoorClosed,
};

export const TYPE_TONES: Record<CalendarType, Tone> = {
  interview: "info",
  trade_test: "brand",
  training: "success",
  travel: "gold",
  requirement: "warning",
  contract_end: "neutral",
  passport: "warning",
  help_request: "danger",
  follow_up: "neutral",
  event: "brand",
  staff_leave: "neutral",
  office_holiday: "neutral",
};
