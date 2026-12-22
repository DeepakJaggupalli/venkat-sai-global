import { LinkTabs } from "@/components/shared/link-tabs";
import type { SelectOption } from "@/components/shared/types";
import type { SearchParams } from "@/lib/http";
import { BRANCH_PARAM } from "@/modules/branches/labels";

function hrefWith(pathname: string, searchParams: SearchParams, branchId: string | null): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    // The page number restarts when the branch changes.
    if (key === BRANCH_PARAM || key === "page" || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) next.append(key, v);
  }
  if (branchId) next.set(BRANCH_PARAM, branchId);
  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * Branch filter as link tabs ("All branches", then each branch) on the bookings and token queue lists. Keeps the other
 * search params. Renders nothing without options (ops.branch_filters off, or fewer than two active branches:
 * branchFilterOptions returns none).
 */
export function BranchFilterLinks({ pathname, searchParams, options, current }: { pathname: string; searchParams: SearchParams; options: SelectOption[]; current: string | undefined }) {
  if (!options.length) return null;
  const all = hrefWith(pathname, searchParams, null);
  const items = [{ href: all, label: "All branches" }, ...options.map((o) => ({ href: hrefWith(pathname, searchParams, o.value), label: o.label }))];
  const active = current && options.some((o) => o.value === current) ? hrefWith(pathname, searchParams, current) : all;
  return <LinkTabs label="Branch" items={items} activeHref={active} />;
}
