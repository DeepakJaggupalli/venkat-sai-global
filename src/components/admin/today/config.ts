/**
 * Quick actions row of the Today board (client-safe, pure). Each button shows only when the viewer passes the
 * requireStaff() rule of the page it opens and that page's switch is on, so nobody lands on "no access" or "not found".
 */
import { CalendarPlus, FileSpreadsheet, ListPlus, Megaphone, MessageCircle, type LucideIcon } from "lucide-react";

import { allows, type PermissionRule } from "@/components/admin/command-centre/config";
import type { FeatureKey } from "@/config/features";

export type TodayQuickAction = PermissionRule & {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** The page's switch (requireFeature), when it has one. */
  feature?: FeatureKey;
};

export const TODAY_QUICK_ACTIONS: readonly TodayQuickAction[] = [
  // One CV or a whole sheet: the add flow of Applicants and CVs is the Excel import (layout candidates.view, page candidates.manage).
  { key: "add-cv", label: "Add CVs", href: "/admin/cv-submissions/import", icon: FileSpreadsheet, permission: ["candidates.view", "candidates.manage"], feature: "ops.cv_import" },
  { key: "book-test", label: "Book a trade test date", href: "/admin/bookings/new", icon: CalendarPlus, permission: "recruitment.assessments" },
  // My tasks is open to every staff member while staff tasks are on; "New task" is the first button on the page.
  { key: "new-task", label: "New task", href: "/admin/tasks", icon: ListPlus, feature: "ops.staff_tasks" },
  // The posters layout needs content.view, the new poster page content.edit and media.manage.
  { key: "new-requirement", label: "New requirement", href: "/admin/requirements/posters/new", icon: Megaphone, permission: ["content.view", "content.edit", "media.manage"], feature: "site.requirements" },
  { key: "whatsapp-batch", label: "WhatsApp batch", href: "/admin/whatsapp/new", icon: MessageCircle, permission: ["candidates.manage", "candidates.view"], feature: "ops.whatsapp_batches" },
];

export function todayQuickActions(permissions: ReadonlySet<string>, on: ReadonlySet<FeatureKey>): TodayQuickAction[] {
  return TODAY_QUICK_ACTIONS.filter((a) => allows(permissions, a) && (!a.feature || on.has(a.feature)));
}
