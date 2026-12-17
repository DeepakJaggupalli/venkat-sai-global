import { LinkTabs } from "@/components/shared/link-tabs";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/** Tabs of the notification admin. "Rules" shows while notification rules, quiet hours or staff phone alerts are on. */
export async function NotificationAdminTabs({ canTemplates, canLogs }: { canTemplates: boolean; canLogs: boolean }) {
  const on = await enabledFeatures();
  const rules = canTemplates && (on.has("notifications.event_rules") || on.has("notifications.quiet_hours") || on.has("notifications.staff_push"));
  const items = [
    ...(canTemplates ? [{ href: "/admin/notifications", label: "Templates", match: "exact" as const }] : []),
    ...(rules ? [{ href: "/admin/notifications/rules", label: "Rules" }] : []),
    ...(canLogs ? [{ href: "/admin/notifications/deliveries", label: "Delivery log" }] : []),
  ];
  if (items.length < 2) return null;
  return <LinkTabs label="Notification settings" items={items} />;
}
