import { DoorClosed, DoorOpen, ExternalLink, Printer, RefreshCw } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { CopyButton } from "@/components/shared/copy-button";
import { IfFeature } from "@/components/shared/if-feature";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { renewLinkAction, setDoorOpenAction } from "@/modules/walkin-queue/actions";
import { QUEUE_ADMIN_PATH } from "@/modules/walkin-queue/schemas";

function LinkBox({ url, label, testId }: { url: string; label: string; testId: string }) {
  return (
    <div className="flex items-center gap-2">
      <input readOnly value={url} aria-label={label} data-testid={testId} className="h-9 min-w-0 flex-1 rounded-md border border-input bg-surface-subtle px-2 font-mono text-xs text-foreground" />
      <CopyButton value={url} label={label} variant="outline" size="sm" />
    </div>
  );
}

/**
 * The waiting-room screen link (copy, open, new link) and the door QR (on/off, link, poster, new link). Every link
 * ends with the queue's date; a new link stops every older copy at once.
 */
export function LinksCard({ dayId, displayUrl, doorUrl, doorOpen }: { dayId: string; displayUrl: string; doorUrl: string; doorOpen: boolean }) {
  return (
    <SectionCard title="Waiting-room screen and door QR" headingLevel="h2" description="The screen shows token numbers and counters only. Links stop working at the end of the queue's date.">
      <div className="space-y-6">
        <div className="space-y-3" data-testid="display-link-panel">
          <h3 className="text-sm font-semibold text-foreground">Screen link</h3>
          <p className="text-sm text-muted-foreground">Open it on the TV browser and press Start display. If the TV goes to sleep, turn off its screen saver in the TV settings.</p>
          <LinkBox url={displayUrl} label="Screen link" testId="display-url" />
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={displayUrl} target="_blank" rel="noopener noreferrer" data-testid="open-display">
                <ExternalLink aria-hidden="true" />
                Open the screen
              </a>
            </Button>
            <ActionButton
              action={renewLinkAction.bind(null, { dayId, link: "display" })}
              icon={<RefreshCw aria-hidden="true" />}
              testId="display-new-link"
              confirm={{ title: "Make a new screen link?", description: "The current link stops at once (for example if a photo of it was shared). Open the new link on the TV.", confirmLabel: "New link" }}
            >
              New link
            </ActionButton>
          </div>
        </div>
        <IfFeature feature="ops.walkin_queue_self_service">
          <div className="space-y-3 border-t border-border pt-5" data-testid="door-panel" data-door={doorOpen ? "open" : "closed"}>
            <h3 className="text-sm font-semibold text-foreground">Door QR</h3>
            <p className="text-sm text-muted-foreground">
              {doorOpen
                ? "On: people scan the poster at the door and get a token on their phone. Door walk-ins appear in the waiting list with a Make booking button."
                : "Off: only the desk gives tokens. Turn it on to let people take a token by scanning the poster."}
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionButton
                action={setDoorOpenAction.bind(null, { dayId, open: !doorOpen })}
                variant={doorOpen ? "outline" : "default"}
                icon={doorOpen ? <DoorClosed aria-hidden="true" /> : <DoorOpen aria-hidden="true" />}
                testId="door-toggle"
              >
                {doorOpen ? "Turn door QR off" : "Turn door QR on"}
              </ActionButton>
              {doorOpen ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`${QUEUE_ADMIN_PATH}/${dayId}/poster`} data-testid="print-poster">
                    <Printer aria-hidden="true" />
                    Print the poster
                  </Link>
                </Button>
              ) : null}
            </div>
            {doorOpen ? (
              <>
                <LinkBox url={doorUrl} label="Door link" testId="door-url" />
                <ActionButton
                  action={renewLinkAction.bind(null, { dayId, link: "door" })}
                  icon={<RefreshCw aria-hidden="true" />}
                  testId="door-new-link"
                  confirm={{ title: "Make a new door link?", description: "The poster's QR code stops working at once. Print the poster again.", confirmLabel: "New link" }}
                >
                  New door link
                </ActionButton>
              </>
            ) : null}
          </div>
        </IfFeature>
      </div>
    </SectionCard>
  );
}
