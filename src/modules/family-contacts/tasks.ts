import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/**
 * family_contacts.sync (every 15 minutes): message families when a worker abroad checks in safely (does nothing while
 * either switch is off). family_contacts.cleanup (daily): delete contacts after the retention period; it runs even
 * while the switch is off, because stored personal data must still be deleted on time.
 */
export const tasks: TaskHandlers = {
  "family_contacts.sync": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("family_contacts.sync", ctx)) return;
    const { syncSafeCheckinMessages } = await import("./service");
    const created = await syncSafeCheckinMessages();
    ctx.log("family_contacts.sync finished", { created });
  },
  "family_contacts.cleanup": async (_payload, ctx) => {
    const { cleanupFamilyContacts } = await import("./service");
    const removed = await cleanupFamilyContacts();
    ctx.log("family_contacts.cleanup finished", { removed });
  },
};
