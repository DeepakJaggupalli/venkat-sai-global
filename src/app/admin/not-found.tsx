import { NotFoundView } from "@/components/shared/not-found-view";
import { featureOn } from "@/modules/settings/feature-gate";

/** Unknown ids and links inside the Command Centre (the menu stays available; the guide link follows admin.help). */
export default async function AdminNotFound() {
  const helpOn = await featureOn("admin.help");
  return <NotFoundView homeHref="/admin" secondary={helpOn ? { label: "How to use", href: "/admin/help" } : undefined} />;
}
