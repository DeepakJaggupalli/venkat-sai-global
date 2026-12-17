import { StatusBadge } from "@/components/shared/status-badge";

export type LookUse = { key: string; label: string; description: string; on: boolean };

/** Where the letterhead and the refreshed email are used, each with its switch state in words (never colour only). */
export function LookUses({ items }: { items: readonly LookUse[] }) {
  return (
    <ul className="divide-y" data-testid="branding-uses">
      {items.map((item) => (
        <li key={item.key} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-medium">{item.label}</p>
            <p className="text-xs text-muted-foreground">{item.description}</p>
          </div>
          <StatusBadge tone={item.on ? "success" : "neutral"}>{item.on ? "On" : "Off, previous look"}</StatusBadge>
        </li>
      ))}
    </ul>
  );
}
