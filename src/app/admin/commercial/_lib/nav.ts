import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";

export const ADMIN_COMMERCIAL = "/admin/commercial";

/**
 * Who may open the Revenue & billing area at all (any one of these), enforced by its layout. Route handlers do not run
 * layouts, so the ones under this area check it themselves and are never wider than the pages.
 */
export const COMMERCIAL_AREA_PERMISSIONS: PlatformPermission[] = ["commercial.view", "partners.settlements", "commercial.office_expenses"];

/** Tabs of the Revenue & billing area; an item with `feature` is hidden while that switch is off. */
export const commercialNav: { href: string; label: string; match: "exact" | "prefix"; permission: PlatformPermission; feature?: FeatureKey }[] = [
  { href: ADMIN_COMMERCIAL, label: "Overview", match: "exact", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/plans`, label: "Plans", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/subscriptions`, label: "Subscriptions", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/invoices`, label: "Invoices", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/worker-invoices`, label: "Worker invoices", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/profit`, label: "Costs and profit", match: "prefix", permission: "commercial.reports", feature: "commercial.requirement_costs" },
  { href: `${ADMIN_COMMERCIAL}/expenses`, label: "Office expenses", match: "prefix", permission: "commercial.office_expenses", feature: "commercial.office_expenses" },
  { href: `${ADMIN_COMMERCIAL}/payments`, label: "Payments", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/refunds`, label: "Refunds", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/disputes`, label: "Disputes", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/coupons`, label: "Coupons", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/tax-rates`, label: "Tax rates", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/seller`, label: "Seller details", match: "prefix", permission: "commercial.view" },
  { href: `${ADMIN_COMMERCIAL}/settlements`, label: "Partner settlements", match: "prefix", permission: "partners.settlements" },
];

/** Breadcrumb root for Command Centre commercial pages. */
export const COMMERCIAL_CRUMB = { label: "Revenue & billing", href: ADMIN_COMMERCIAL };
