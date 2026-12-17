import { StatusBadge } from "@/components/shared/status-badge";
import type { NoticeKind } from "@/db/schema/content";
import { NOTICE_KIND_ICONS, NOTICE_KIND_LABELS, NOTICE_KIND_TONES } from "@/modules/notices/labels";

/** The kind of a notice as icon + text (never colour only). `label` overrides the English label (worker pages). */
export function NoticeKindBadge({ kind, label, size = "sm" }: { kind: NoticeKind; label?: string; size?: "sm" | "md" }) {
  const Icon = NOTICE_KIND_ICONS[kind];
  return (
    <StatusBadge tone={NOTICE_KIND_TONES[kind]} size={size} icon={<Icon aria-hidden className="size-3.5" />}>
      {label ?? NOTICE_KIND_LABELS[kind]}
    </StatusBadge>
  );
}
