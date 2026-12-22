import { loadSearchLimits } from "@/modules/staff-search/queries";

import { StaffSearchHost } from "./palette-host";

/** Server part of the top bar search: reads the "Staff search" settings and renders the client palette host. */
export async function StaffSearchTopbar({ permissions, features }: { permissions: readonly string[]; features: readonly string[] }) {
  const { perGroup, minChars } = await loadSearchLimits();
  return <StaffSearchHost permissions={permissions} features={features} perGroup={perGroup} minChars={minChars} />;
}
