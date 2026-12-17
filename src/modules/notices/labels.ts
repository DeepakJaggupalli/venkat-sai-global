/**
 * Notice board kinds: English labels and hints for the Command Centre, icons and badge tones for every view
 * (client-safe; type-only schema import). Worker-facing labels are in the `worker-notices` catalogue (`kind.<kind>`).
 */
import { CalendarClock, DoorClosed, Megaphone, Users, type LucideIcon } from "lucide-react";

import type { Tone } from "@/components/shared/tones";
import type { NoticeKind } from "@/db/schema/content";

export const NOTICE_KIND_LABELS = {
  general: "General notice",
  office_closed: "Office closed",
  new_drive: "New drive",
  deadline: "Deadline",
} as const satisfies Record<NoticeKind, string>;

export const NOTICE_KIND_VALUES = Object.keys(NOTICE_KIND_LABELS) as [NoticeKind, ...NoticeKind[]];

export const NOTICE_KIND_HINTS: Record<NoticeKind, string> = {
  general: "Any other update from the office.",
  office_closed: "Holidays or days the office and testing centre are closed.",
  new_drive: "A new recruitment drive, trade test day or interview day.",
  deadline: "A last date, for example to send documents or to apply.",
};

export const NOTICE_KIND_ICONS: Record<NoticeKind, LucideIcon> = {
  general: Megaphone,
  office_closed: DoorClosed,
  new_drive: Users,
  deadline: CalendarClock,
};

export const NOTICE_KIND_TONES: Record<NoticeKind, Tone> = {
  general: "neutral",
  office_closed: "warning",
  new_drive: "brand",
  deadline: "gold",
};
