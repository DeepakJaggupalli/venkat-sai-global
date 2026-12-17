import { Eye } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { endPreviewAction, startPreviewAction } from "@/modules/public-text/actions";
import { previewUntil } from "@/modules/public-text/preview";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * Draft preview controls (switch site.text_preview): start a preview for the signed-in staff member, or show until when
 * it lasts with a link to the page and End preview. Hidden while the switch is off.
 */
export async function PublicTextPreviewBar({ path, timeZone }: { path?: string; timeZone: string }) {
  const [on, until] = await Promise.all([featureOn("site.text_preview"), previewUntil()]);
  if (!on) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-subtle p-4 text-sm" data-testid="public-text-preview">
      <Eye aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      {until ? (
        <>
          <span className="min-w-0 flex-1">
            Preview is on until <DateText value={until} mode="datetime" timeZone={timeZone} />: you see the saved drafts on the website. Visitors never see drafts.
          </span>
          {path ? (
            <a href={path} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-strong underline-offset-4 hover:underline">
              Open the page<span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
          <ActionButton action={endPreviewAction.bind(null, {})}>End preview</ActionButton>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1">Preview drafts shows the saved drafts on the real pages, only to you, before they are published.</span>
          <ActionButton action={startPreviewAction.bind(null, {})} icon={<Eye aria-hidden="true" />}>
            Preview drafts
          </ActionButton>
        </>
      )}
    </div>
  );
}
