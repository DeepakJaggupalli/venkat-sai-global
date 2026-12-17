import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  FileCheck2,
  FileWarning,
  GraduationCap,
  HardHat,
  LifeBuoy,
  type LucideIcon,
  Plane,
  PlaneTakeoff,
  ScrollText,
  Search,
  Stamp,
  Stethoscope,
  Ticket,
  UserCircle,
  Users,
  Wallet,
} from "lucide-react";

import type { TFunction } from "@/i18n/server";

import type { NextStep, NextStepKey } from "../../_lib/next-step";

const ICONS: Record<NextStepKey, LucideIcon> = {
  help: LifeBuoy,
  contract: ScrollText,
  salary: Wallet,
  documentRequests: FileCheck2,
  rejectedDocuments: FileWarning,
  travelDocuments: Plane,
  travelProblem: AlertTriangle,
  medical: Stethoscope,
  interview: CalendarClock,
  tradeTest: HardHat,
  interviewDay: Users,
  training: GraduationCap,
  bookTest: CalendarCheck,
  travelMedical: Stethoscope,
  travelVisa: Stamp,
  travelTicket: Ticket,
  travelReady: PlaneTakeoff,
  profile: UserCircle,
  jobs: Search,
};

/** Shown with a red edge (the words say it too). */
const URGENT = new Set<NextStepKey>(["help", "travelProblem"]);

export type NextStepView = { title: string; body: string; cta: string; icon: LucideIcon; urgent: boolean };

/**
 * Words of the picked step: worker-home `next.<key>.title/body/cta` (`tw`). The profile step names the checklist item
 * with the People Portal's own checklist wording (`td`, talent-dashboard `home.checklist.<item>`).
 */
export function nextStepView(step: NextStep, tw: TFunction, td: TFunction): NextStepView {
  const vars =
    step.key === "profile" ? { item: td(`home.checklist.${String(step.vars.item)}`), hint: td(`home.checklist.${String(step.vars.item)}.hint`) } : step.vars;
  return {
    title: tw(`next.${step.key}.title`, vars),
    body: tw(`next.${step.key}.body`, vars),
    cta: tw(`next.${step.key}.cta`, vars),
    icon: ICONS[step.key],
    urgent: URGENT.has(step.key),
  };
}
