import { ExternalLink } from "lucide-react";

import { CopyButton } from "@/components/shared/copy-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ShareKitSiteCard } from "@/modules/share-kit/service";
import { SHARE_IMAGE_LABELS } from "@/modules/share-kit/sites";

/**
 * One site of the share kit: the ready text (read-only, with Copy text), the site's own link (Copy link), Open site
 * (new tab), the picture size to use and, with tracking links on, the visits and CVs from this site.
 */
export function ShareKitSiteCardView({ site, imageHint }: { site: ShareKitSiteCard; imageHint: string }) {
  const textId = `share-text-${site.key}`;
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-white p-4" data-testid={`share-site-${site.key}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-heading text-base font-semibold text-foreground">{site.name}</h3>
        <StatusBadge tone="neutral" size="sm">
          Picture: {SHARE_IMAGE_LABELS[site.image]} ({imageHint})
        </StatusBadge>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={textId}>Ready text for {site.name}</Label>
        <Textarea id={textId} value={site.text} readOnly rows={8} className="field-sizing-fixed min-h-40 font-mono text-sm" />
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">Link for {site.name}</p>
        <p className="break-all rounded-md bg-surface-subtle px-2 py-1.5 font-mono text-xs text-foreground">{site.link}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <CopyButton value={site.text} label={`${site.name} text`} showLabel size="sm" variant="outline" />
        <CopyButton value={site.link} label={`${site.name} link`} showLabel size="sm" variant="outline" />
        <Button asChild size="sm">
          <a href={site.openUrl} target="_blank" rel="noopener noreferrer" data-testid={`share-open-${site.key}`}>
            <ExternalLink aria-hidden="true" />
            Open {site.name}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </Button>
      </div>

      {site.counts ? (
        <dl className="mt-auto flex gap-6 border-t border-border pt-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Visits</dt>
            <dd className="text-lg font-semibold tabular-nums text-foreground">{site.counts.visits}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">CVs</dt>
            <dd className="text-lg font-semibold tabular-nums text-foreground">{site.counts.cvs}</dd>
          </div>
        </dl>
      ) : null}
    </li>
  );
}
