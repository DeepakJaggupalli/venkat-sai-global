import { ForbiddenView } from "@/components/shared/forbidden-view";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * A staff member whose role does not include a page (requireStaff(permission) → forbidden()). Rendered inside the
 * Command Centre shell, so they keep the menu of what their role allows instead of the site-wide 403 page.
 * Non-staff accounts are refused by the layout and still get the site-wide page. The guide link follows admin.help.
 */
export default async function AdminForbidden() {
  const helpOn = await featureOn("admin.help");
  return (
    <ForbiddenView
      homeHref="/admin"
      secondary={helpOn ? { label: "How to use", href: "/admin/help" } : undefined}
      description="Your staff role does not include this area. Ask the owner or a Super Admin to change your role if you need it."
    />
  );
}
