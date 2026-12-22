import { CopyButton } from "@/components/shared/copy-button";
import { campaignShortPath } from "@/modules/qr-campaigns/labels";

/** The short link /q/<code> as text with a copy button (copies the full address to paste in WhatsApp or an ad). */
export function ShortLink({ code, url, showLabel = false }: { code: string; url: string; showLabel?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <code className="font-mono text-xs break-all text-foreground">{campaignShortPath(code)}</code>
      <CopyButton value={url} label={showLabel ? "link" : `short link ${campaignShortPath(code)}`} showLabel={showLabel} size={showLabel ? "sm" : "icon-sm"} variant={showLabel ? "outline" : "ghost"} />
    </span>
  );
}
