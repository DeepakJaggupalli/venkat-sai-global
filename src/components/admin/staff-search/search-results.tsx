import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import type { StaffSearchGroup } from "@/modules/staff-search/sources";

import { SOURCE_ICON } from "./source-icons";

/** One card per kind of record on /admin/search: name, reference, a short detail line and the status word. */
export function StaffSearchGroupCard({ group }: { group: StaffSearchGroup }) {
  const Icon = SOURCE_ICON[group.source];
  const shown = `${group.hits.length} shown${group.more ? ", more match" : ""}`;
  return (
    <SectionCard
      title={group.label}
      description={shown}
      icon={<Icon />}
      action={group.seeAll ? { label: group.seeAll.label, href: group.seeAll.href } : undefined}
      flush
    >
      <ul className="divide-y divide-border">
        {group.hits.map((hit) => (
          <li key={hit.id}>
            <Link
              href={hit.href}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
            >
              <span className="min-w-0 font-medium text-teal-strong underline-offset-4 hover:underline">{hit.title}</span>
              {hit.code ? <span className="font-mono text-xs text-muted-foreground">{hit.code}</span> : null}
              {hit.detail ? <span className="min-w-0 text-sm text-muted-foreground">{hit.detail}</span> : null}
              {hit.status ? <span className="ml-auto rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium text-foreground">{hit.status}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
