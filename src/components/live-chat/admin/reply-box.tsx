"use client";

import { useActionState, useRef, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues, resetFormValues } from "@/components/shared/form/keep-values";
import { Textarea } from "@/components/ui/textarea";
import { LIVE_CHAT_MESSAGE_MAX } from "@/db/schema/live-chats";
import { replyToLiveChatAction } from "@/modules/live-chat/actions";

/**
 * Staff reply box of a website chat (the composer behaviour of the messages module: Ctrl/⌘+Enter sends, the text is
 * kept after an error). Plain text only; the visitor sees it in their window within the poll interval.
 */
export function LiveChatReplyBox({ chatId }: { chatId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [length, setLength] = useState(0);
  const [state, formAction] = useActionState(replyToLiveChatAction, null);
  useActionToast(state, {
    onSuccess: () => {
      resetFormValues(formRef.current);
      setLength(0);
    },
  });

  return (
    <form ref={formRef} action={formAction} onResetCapture={keepFormValues} className="space-y-3" noValidate data-testid="live-chat-reply">
      <FormErrorAlert state={state} />
      <input type="hidden" name="id" value={chatId} />
      <FormField label="Your reply" name="body" required state={state} hint={`${length} of ${LIVE_CHAT_MESSAGE_MAX} characters. Ctrl+Enter sends. Never promise a job, a visa or a date, and never ask for money.`}>
        <Textarea
          rows={4}
          maxLength={LIVE_CHAT_MESSAGE_MAX}
          onChange={(e) => setLength(e.target.value.length)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
        />
      </FormField>
      <div className="flex justify-end">
        <SubmitButton pendingLabel="Sending…">Send reply</SubmitButton>
      </div>
    </form>
  );
}
