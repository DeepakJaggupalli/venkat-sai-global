import { ArrowRight, type LucideIcon, Wrench } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/dashboard";

export type WorkerToolLink = { href: string; label: string; icon: LucideIcon };

export type WorkerToolsCardProps = {
  title: string;
  description: string;
  items: readonly WorkerToolLink[];
  className?: string;
};

/**
 * People Portal home: the free worker tools as large tap targets (56px rows, two columns from small tablets up).
 * The page passes only tools whose switch is on; nothing renders when none is left.
 */
export function WorkerToolsCard({ title, description, items, className }: WorkerToolsCardProps) {
  if (!items.length) return null;
  return (
    <SectionCard title={title} description={description} icon={Wrench} className={className}>
      <ul className="grid gap-2 sm:grid-cols-2" data-testid="talent-home-tools">
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-white px-3 py-2 text-base font-semibold text-foreground transition-colors duration-150 hover:border-[#c9cdd5] hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
            >
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text [&_svg]:size-[18px]">
                <Icon />
              </span>
              <span className="min-w-0 flex-1 leading-snug">{label}</span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
