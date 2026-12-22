import { Fingerprint, Mail, Phone } from "lucide-react";

import { StatusBadge } from "@/components/shared/status-badge";
import type { CvMergeMatchField } from "@/db/schema/cv-merges";
import { MATCH_LABELS } from "@/modules/duplicates/rules";

const ICONS = { phone: Phone, email: Mail, passport: Fingerprint } as const;

/** "Same phone / email / passport" chips (text + icon; never colour alone). */
export function MatchBadges({ matched }: { matched: readonly CvMergeMatchField[] }) {
  if (!matched.length) return <span className="text-sm text-muted-foreground">Nothing in common now</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {matched.map((field) => {
        const Icon = ICONS[field];
        return (
          <StatusBadge key={field} tone="warning" size="sm">
            <Icon aria-hidden="true" className="size-3" />
            Same {MATCH_LABELS[field].toLowerCase()}
          </StatusBadge>
        );
      })}
    </span>
  );
}
