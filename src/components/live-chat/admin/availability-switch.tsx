"use client";

import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";
import { toast } from "sonner";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setChatAvailabilityAction } from "@/modules/live-chat/actions";

/** "Available for chat": while on and the inbox is open, website visitors see that someone is available. */
export function ChatAvailabilitySwitch({ available, presenceMinutes }: { available: boolean; presenceMinutes: number }) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();

  return (
    <div className="flex items-start gap-3">
      <Switch
        id={id}
        checked={available}
        disabled={pending}
        aria-describedby={`${id}-hint`}
        onCheckedChange={(next) =>
          start(async () => {
            const result = await setChatAvailabilityAction({ available: next });
            if (result.ok) {
              toast.success(result.message ?? "Saved");
              router.refresh();
            } else toast.error(result.error);
          })
        }
        data-testid="live-chat-available"
      />
      <div className="space-y-0.5">
        <Label htmlFor={id}>Available for chat</Label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {available ? `On. You count as available while this inbox was open in the last ${presenceMinutes} minutes.` : "Off. Visitors see that nobody is available unless a colleague is."}
        </p>
      </div>
    </div>
  );
}
