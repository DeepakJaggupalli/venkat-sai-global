import { Eye, EyeOff, Trash2 } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { removePartnerCheckEntryAction, setPartnerCheckListedAction } from "@/modules/partner-trust/actions";

/** Hide, show or remove a partner's public check entry (partners.manage; the page renders it only for them). */
export function ListedActions({ entryId, isListed, partnerName }: { entryId: string; isListed: boolean; partnerName: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {isListed ? (
        <ActionButton action={setPartnerCheckListedAction.bind(null, { id: entryId, listed: false })} icon={<EyeOff aria-hidden="true" />} testId="hide-partner">
          Hide
        </ActionButton>
      ) : (
        <ActionButton action={setPartnerCheckListedAction.bind(null, { id: entryId, listed: true })} icon={<Eye aria-hidden="true" />} testId="show-partner">
          Show
        </ActionButton>
      )}
      <ActionButton
        action={removePartnerCheckEntryAction.bind(null, { id: entryId })}
        icon={<Trash2 aria-hidden="true" />}
        confirm={{
          title: `Remove ${partnerName} from the public check?`,
          description: "The public check stops confirming this partner and its contacts are deleted. Hide it instead if it may come back.",
          destructive: true,
          confirmLabel: "Remove",
        }}
        testId="remove-partner"
      >
        Remove
      </ActionButton>
    </div>
  );
}
