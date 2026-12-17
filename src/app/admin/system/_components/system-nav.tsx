import { LinkTabs } from "@/components/shared/link-tabs";
import { featureOn } from "@/modules/settings/feature-gate";

/** Tabs of the System pages (every page that shows them already requires system.jobs). */
export async function SystemNav({ showOutbox }: { showOutbox: boolean }) {
  const showSchedule = await featureOn("system.task_panel");
  return (
    <LinkTabs
      label="System sections"
      items={[
        { href: "/admin/system", label: "Health", match: "exact" },
        { href: "/admin/system/tasks", label: "Task queue" },
        ...(showSchedule ? [{ href: "/admin/system/schedule", label: "Scheduled tasks", match: "prefix" as const }] : []),
        ...(showOutbox ? [{ href: "/admin/system/dev-outbox", label: "Development outbox" }] : []),
      ]}
    />
  );
}
