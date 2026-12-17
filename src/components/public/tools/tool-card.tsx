import { ArrowRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

/**
 * One card of the worker tools hub: icon, name, one plain sentence and the whole card as one link. Uses the shared
 * card tokens (`card-surface`, `shadow-card`), so a restyle of the public look reaches it without editing this file.
 */
export function ToolCard({ href, icon: Icon, title, text, openLabel, testId }: { href: string; icon: LucideIcon; title: string; text: string; openLabel: string; testId?: string }) {
  return (
    <article className="h-full">
      <Link
        href={href}
        className="card-surface group flex h-full flex-col gap-4 rounded-3xl p-6 shadow-card transition-shadow hover:shadow-card-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        data-testid={testId}
      >
        <span aria-hidden="true" className="inline-flex size-11 items-center justify-center rounded-2xl bg-teal-soft text-teal-strong print:hidden">
          <Icon className="size-5" />
        </span>
        <span className="space-y-2">
          <span className="block font-heading text-lg font-semibold text-foreground">{title}</span>
          <span className="block text-base leading-7 text-muted-foreground">{text}</span>
        </span>
        <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-teal-strong print:hidden">
          {openLabel}
          <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </span>
      </Link>
    </article>
  );
}
