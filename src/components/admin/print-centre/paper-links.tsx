import { ExternalLink, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { PrintFilters, PrintItemFor, PrintItemKind, PrintRowFor } from "@/modules/print-centre/registry";

/**
 * One button per paper of a row. Every paper opens its own page or route in a new tab (that page or route checks its
 * own switch, permission and two-factor rule again); `forName` names the row for screen readers ("for TT-0012").
 */
export function PaperLinks<K extends PrintItemKind>({ items, row, filters, forName }: { items: readonly PrintItemFor<K>[]; row: PrintRowFor<K>; filters: PrintFilters; forName?: string }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={forName ? `Papers for ${forName}` : "Papers"}>
      {items.map((item) => {
        const Icon = item.page ? ExternalLink : Printer;
        return (
          <li key={item.id}>
            <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-9">
              <a href={item.href(row, filters)} target="_blank" rel="noopener" data-testid={`print-${item.id}`}>
                <Icon aria-hidden="true" />
                {item.label}
                <span className="sr-only">
                  {forName ? ` for ${forName}` : ""} (opens in a new tab)
                </span>
              </a>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
