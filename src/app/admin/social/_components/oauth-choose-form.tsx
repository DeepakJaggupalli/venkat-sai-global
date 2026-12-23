"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { fieldErrorsFor, FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import type { ActionState } from "@/lib/actions";
import { chooseSocialOAuthTargetAction } from "@/modules/social/actions";
import type { SocialOAuthAccount } from "@/modules/social/rules";

/** Pick the location or Page to post to (radio list; the action checks the value against the saved choices). */
export function SocialOAuthChooseForm({
  account,
  legend,
  options,
  returnHref,
}: {
  account: SocialOAuthAccount;
  legend: string;
  options: { value: string; label: string }[];
  returnHref: string;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState<ActionState<undefined>, FormData>(chooseSocialOAuthTargetAction, null);
  useActionToast(state, { onSuccess: () => router.push(returnHref) });
  const errors = fieldErrorsFor(state, "choice");
  const errorId = `choose-${account}-error`;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="account" value={account} />
      <FormErrorAlert state={state} />
      <fieldset className="space-y-3" aria-describedby={errors?.length ? errorId : undefined} aria-invalid={errors?.length ? true : undefined}>
        <legend className="text-sm font-medium">{legend}</legend>
        <ul className="space-y-2">
          {options.map((option, i) => {
            const id = `choose-${account}-${i}`;
            return (
              <li key={option.value}>
                <label htmlFor={id} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm">
                  <input id={id} type="radio" name="choice" value={option.value} required defaultChecked={options.length === 1} className="size-4 accent-foreground" />
                  <span>{option.label}</span>
                </label>
              </li>
            );
          })}
        </ul>
        {errors?.length ? (
          <p id={errorId} className="text-sm text-danger-strong">
            {errors.join(" ")}
          </p>
        ) : null}
      </fieldset>
      <SubmitButton pendingLabel="Connecting and testing…">Connect and test</SubmitButton>
    </form>
  );
}
