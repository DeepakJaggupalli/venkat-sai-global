import { toDataURL } from "qrcode";

import { ActionButton } from "@/components/admin/action-button";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { copySignupLinkAction, makeSignupLinkAction, setSignupsOpenAction, stopSignupLinkAction } from "@/modules/campus-drives/actions";
import { signupLink } from "@/modules/campus-drives/link";
import type { DriveAdminDetail } from "@/modules/campus-drives/queries";

/**
 * The students' sign-up link of a drive: its state, then (training.manage) Make a link / Make a new link, Copy link,
 * the QR code to print or show, Stop link, and Open or Close sign-ups. A new link stops every older copy.
 */
export async function SignupLinkCard({ detail, canManage, signupOn, timeZone }: { detail: DriveAdminDetail; canManage: boolean; signupOn: boolean; timeZone?: string }) {
  const { drive, link, linkLive, linkEndsAt } = detail;
  const active = drive.status === "planned" || drive.status === "open";
  const signupsOpen = link?.signupsOpen ?? true;
  const url = linkLive && link?.linkIssuedAt ? signupLink(drive.id, link.linkIssuedAt, link.linkVersion).url : null;
  const qr = url && signupOn ? await toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: "M" }) : null;

  return (
    <div className="space-y-4" data-testid="campus-link-card">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={linkLive ? "success" : "neutral"} srPrefix="Link:">
          {linkLive ? "Link works" : link?.linkVersion ? "Link stopped or ended" : "No link yet"}
        </StatusBadge>
        <StatusBadge tone={signupsOpen ? "info" : "warning"} srPrefix="Sign-ups:">
          {signupsOpen ? "Sign-ups open" : "Sign-ups closed"}
        </StatusBadge>
        {linkLive && linkEndsAt ? (
          <span className="text-sm text-muted-foreground">
            Works until <DateText value={linkEndsAt} timeZone={timeZone} />
          </span>
        ) : null}
      </div>
      {!signupOn ? <p className="text-sm text-muted-foreground">Student sign-up by link is switched off in Settings, Features, so the link shows that sign-ups are closed.</p> : null}
      {!active ? <p className="text-sm text-muted-foreground">The drive is {drive.status}, so the link no longer takes sign-ups.</p> : null}

      {canManage ? (
        <div className="space-y-3">
          {url && signupOn ? <CopyLinkButton action={copySignupLinkAction.bind(null, { driveId: drive.id })} label="Copy link" testId="campus-link-copy" /> : null}
          <div className="flex flex-wrap items-center gap-2">
            {active && signupOn ? (
              <ActionButton
                action={makeSignupLinkAction.bind(null, { driveId: drive.id })}
                variant={linkLive ? "outline" : "default"}
                testId="campus-link-make"
                confirm={linkLive ? { title: "Make a new link?", description: "The current link and its QR code stop working at once. Send the new link to the institution.", confirmLabel: "Make a new link" } : undefined}
              >
                {linkLive ? "Make a new link" : "Make the sign-up link"}
              </ActionButton>
            ) : null}
            {linkLive ? (
              <ActionButton
                action={stopSignupLinkAction.bind(null, { driveId: drive.id })}
                variant="ghost"
                testId="campus-link-stop"
                confirm={{ title: "Stop this link?", description: "Every copy of the link and its QR code stop working at once. Sign-ups already made are kept.", confirmLabel: "Stop link", destructive: true }}
              >
                Stop link
              </ActionButton>
            ) : null}
            <ActionButton action={setSignupsOpenAction.bind(null, { driveId: drive.id, open: !signupsOpen })} variant="outline" testId="campus-signups-toggle">
              {signupsOpen ? "Close sign-ups" : "Open sign-ups"}
            </ActionButton>
          </div>
        </div>
      ) : null}

      {qr ? (
        <details className="rounded-xl border border-border p-4">
          <summary className="cursor-pointer text-sm font-medium text-foreground">Show the QR code</summary>
          {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
          <img src={qr} alt="QR code of the student sign-up link for this drive" width={240} height={240} className="mx-auto mt-3 size-60" />
          <p className="mt-2 text-center text-xs text-muted-foreground">Students scan it to open the sign-up page. It stops working with the link.</p>
        </details>
      ) : null}
    </div>
  );
}
