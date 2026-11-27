"use client";

import { useActionState } from "react";

import { FormErrorAlert, FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { submitTaskAction } from "./actions";

/** Send work for one task: a written answer and / or a link (Google Drive, YouTube, GitHub...). */
export function TaskForm({ token, taskId, answer, link, resend }: { token: string; taskId: string; answer: string; link: string; resend: boolean }) {
  const [state, action, pending] = useActionState(submitTaskAction, null);
  return (
    <form action={action} className="space-y-3" data-testid="task-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="taskId" value={taskId} />
      <FormField label="Your answer" name="answer" optional state={state}>
        <Textarea rows={4} defaultValue={answer} maxLength={10000} />
      </FormField>
      <FormField label="Link to your work" name="link" optional state={state} hint="Google Drive, YouTube or another link. Make sure anyone with the link can open it.">
        <Input type="url" inputMode="url" defaultValue={link} maxLength={1000} placeholder="https://" />
      </FormField>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-white hover:bg-[#26262b] disabled:opacity-70" data-testid="task-submit">
          {pending ? "Sending…" : resend ? "Send again" : "Send my work"}
        </button>
        {state?.ok ? (
          <p role="status" className="text-sm font-medium text-success-strong">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
