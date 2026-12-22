import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { LIVE_CHAT_VIEW_PERMISSION } from "@/modules/live-chat/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Checks the switch and the permission before the loading skeleton streams (a real 404 / 403). Each page checks again. */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("site.live_chat");
  await requireStaff(LIVE_CHAT_VIEW_PERMISSION);
  return children;
}
