import { LinkTabs } from "@/components/shared/link-tabs";
import { PARTNER_TRUST_PATH } from "@/modules/partner-trust/links";
import { featureOn } from "@/modules/settings/feature-gate";

/** Section navigation for the partner workflow in the Command Centre (Trust while ops.partner_trust is on). */
export async function PartnerTabs() {
  const trust = await featureOn("ops.partner_trust");
  return (
    <LinkTabs
      label="Partner sections"
      items={[
        { href: "/admin/partners", label: "Assignments", match: "exact" },
        { href: "/admin/partners/submissions", label: "Submissions", match: "prefix" },
        { href: "/admin/partners/performance", label: "Performance", match: "prefix" },
        { href: "/admin/partners/agreements", label: "Agreements", match: "prefix" },
        ...(trust ? [{ href: PARTNER_TRUST_PATH, label: "Trust", match: "prefix" as const }] : []),
      ]}
    />
  );
}
