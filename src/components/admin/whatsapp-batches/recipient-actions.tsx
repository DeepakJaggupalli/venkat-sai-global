"use client";

import { ChevronDown, MessageCircle, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { WhatsappOptOutScope, WhatsappRecipientStatus, WhatsappSkipReason, WhatsappTemplatePurpose } from "@/db/schema/whatsapp-messages";
import type { ActionResult } from "@/lib/actions";
import { markRecipientAction, undoRecipientAction } from "@/modules/whatsapp-batches/actions";
import { defaultStopScope, openChatPath, OPT_OUT_SCOPE_LABELS, OPT_OUT_SCOPE_VALUES, SKIP_REASON_LABELS, SKIP_REASON_VALUES } from "@/modules/whatsapp-batches/rules";

type Row = { id: string; name: string; status: WhatsappRecipientStatus };

/**
 * The buttons of one person in the queue. "Open WhatsApp" is a plain link to the open route (never prefetched: opening
 * reveals the number and is logged). Sent / Skip / Undo are server actions; `onDone` lets the queue move focus on.
 */
export function RecipientActions({
  batchId,
  row,
  purpose,
  canOpen,
  batchOpen,
  onDone,
  idPrefix = "row",
}: {
  batchId: string;
  row: Row;
  purpose: WhatsappTemplatePurpose;
  canOpen: boolean;
  batchOpen: boolean;
  onDone?: (recipientId: string) => void;
  /** Keeps element ids unique when the same person shows twice (next-person bar and table). */
  idPrefix?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<"opted_out" | "wrong_number" | null>(null);

  if (!batchOpen) return null;

  const finish = (result: ActionResult<unknown>, moveOn: boolean) => {
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? "Done");
    router.refresh();
    if (moveOn) onDone?.(row.id);
  };

  const mark = (status: "sent" | "skipped", skipReason?: WhatsappSkipReason, optOutScope?: WhatsappOptOutScope) =>
    markRecipientAction({ batchId, recipientId: row.id, status, skipReason, optOutScope });

  const afterDialog = () => {
    router.refresh();
    onDone?.(row.id);
  };

  const run = (work: () => Promise<ActionResult<unknown>>, moveOn: boolean) => {
    if (pending) return;
    start(async () => {
      finish(await work(), moveOn);
    });
  };

  if (row.status !== "to_send") {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 md:min-h-7"
        aria-disabled={pending || undefined}
        onClick={() => run(() => undoRecipientAction({ batchId, recipientId: row.id }), false)}
      >
        <Undo2 aria-hidden="true" />
        {pending ? "Working…" : "Undo"}
        <span className="sr-only"> for {row.name}</span>
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canOpen ? (
        <Button asChild size="sm" className="min-h-11 md:min-h-7">
          <a href={openChatPath(batchId, row.id)} target="_blank" rel="noopener noreferrer" data-queue-open={row.id}>
            <MessageCircle aria-hidden="true" />
            Open WhatsApp<span className="sr-only"> for {row.name} (opens in a new tab)</span>
          </a>
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 md:min-h-7"
        aria-disabled={pending || undefined}
        data-queue-sent={row.id}
        onClick={() => run(() => mark("sent"), true)}
      >
        {pending ? "Working…" : "Sent"}
        <span className="sr-only"> to {row.name}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-7" aria-disabled={pending || undefined}>
            Skip<span className="sr-only"> {row.name}</span>
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Why skip?</DropdownMenuLabel>
          {SKIP_REASON_VALUES.map((reason) => (
            <DropdownMenuItem
              key={reason}
              onSelect={() => {
                if (reason === "opted_out" || reason === "wrong_number") setDialog(reason);
                else run(() => mark("skipped", reason), true);
              }}
            >
              {SKIP_REASON_LABELS[reason]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={dialog === "opted_out"}
        onOpenChange={(open) => setDialog(open ? "opted_out" : null)}
        title={`${row.name} asked us to stop`}
        description="The number goes on the opt-out list, so it is left out of later batches. Staff can remove it on the Opt-outs page if the person asks."
        confirmLabel="Skip and record opt-out"
        onConfirm={(formData) => {
          const scope = formData.get("optOutScope");
          return mark("skipped", "opted_out", scope === "all" || scope === "job_alerts" ? scope : defaultStopScope(purpose));
        }}
        onSuccess={afterDialog}
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Stop which messages?</legend>
          <RadioGroup name="optOutScope" defaultValue={defaultStopScope(purpose)}>
            {OPT_OUT_SCOPE_VALUES.map((scope) => (
              <div key={scope} className="flex items-center gap-2">
                <RadioGroupItem id={`${idPrefix}-${row.id}-scope-${scope}`} value={scope} />
                <Label htmlFor={`${idPrefix}-${row.id}-scope-${scope}`} className="font-normal">
                  {OPT_OUT_SCOPE_LABELS[scope]}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "wrong_number"}
        onOpenChange={(open) => setDialog(open ? "wrong_number" : null)}
        title="Wrong number?"
        description={`The number of ${row.name} goes on the opt-out list for all WhatsApp messages, so nobody messages it again by mistake. Fix the number on the person's record if you know the right one.`}
        confirmLabel="Skip and block the number"
        onConfirm={() => mark("skipped", "wrong_number")}
        onSuccess={afterDialog}
      />
    </div>
  );
}
