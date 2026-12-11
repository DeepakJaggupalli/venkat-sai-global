"use client";

import { Megaphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { SimpleSelect } from "@/components/shared/selects";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { callNextAction } from "@/modules/walkin-queue/actions";

const ALL = "all";

/**
 * Call next for one counter: the first waiting person, or the first waiting person for one test or interview of the
 * day ("For"), when this counter or room runs only that one.
 */
export function CallNextControl({ dayId, counter, slotOptions, waiting }: { dayId: string; counter: string; slotOptions: SelectOption[]; waiting: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [slot, setSlot] = useState(ALL);
  const selectId = useId();
  const call = () => {
    if (pending) return;
    start(async () => {
      const result = await callNextAction({ dayId, counter, slotId: slot === ALL ? undefined : slot });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.data) toast.success(result.message ?? "Called");
      else toast.info(result.message ?? "Nobody is waiting");
      router.refresh();
    });
  };
  return (
    <div className="space-y-3">
      {slotOptions.length > 1 ? (
        <div className="space-y-1">
          <Label htmlFor={selectId} className="text-xs text-muted-foreground">
            For
          </Label>
          <SimpleSelect id={selectId} value={slot} onValueChange={setSlot} options={[{ value: ALL, label: "Everyone waiting" }, ...slotOptions]} />
        </div>
      ) : null}
      <Button type="button" className="min-h-12 w-full text-base" aria-disabled={pending || waiting === 0 || undefined} onClick={waiting === 0 ? undefined : call} data-testid="call-next">
        <Megaphone aria-hidden="true" />
        {pending ? "Calling…" : "Call next"}
        <span className="sr-only"> to {counter}</span>
      </Button>
      {waiting === 0 ? <p className="text-xs text-muted-foreground">Nobody is waiting.</p> : null}
    </div>
  );
}
