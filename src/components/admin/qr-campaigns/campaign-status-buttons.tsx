import { CirclePause, CirclePlay, CircleStop } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import type { QrCampaignStatus } from "@/db/schema/qr-campaigns";
import { setCampaignStatusAction } from "@/modules/qr-campaigns/actions";

/** Pause, end or restart a campaign (content.edit). Ending asks first; nothing is deleted. */
export function CampaignStatusButtons({ id, status }: { id: string; status: QrCampaignStatus }) {
  return (
    <div className="flex flex-wrap gap-2">
      {status === "active" ? (
        <ActionButton action={setCampaignStatusAction.bind(null, { id, status: "paused" })} icon={<CirclePause aria-hidden="true" />}>
          Pause
        </ActionButton>
      ) : (
        <ActionButton action={setCampaignStatusAction.bind(null, { id, status: "active" })} icon={<CirclePlay aria-hidden="true" />}>
          {status === "ended" ? "Restart" : "Resume"}
        </ActionButton>
      )}
      {status === "ended" ? null : (
        <ActionButton
          action={setCampaignStatusAction.bind(null, { id, status: "ended" })}
          icon={<CircleStop aria-hidden="true" />}
          confirm={{
            title: "End this campaign?",
            description: "The link keeps opening the page so printed posters still work, but nothing more is counted. Visits and results so far are kept.",
            confirmLabel: "End campaign",
          }}
        >
          End
        </ActionButton>
      )}
    </div>
  );
}
