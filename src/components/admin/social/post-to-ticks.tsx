"use client";

import type { SocialTickOption } from "@/modules/social/choices";

export type { SocialTickOption };

/**
 * "Also post to" tick list for publishing forms (social.publish_ticks). Posts `socialChannels[]` plus a hidden
 * `socialChoice=1`, so "nothing ticked" is saved as an empty list instead of falling back to the defaults. A channel
 * that is switched off or not connected shows disabled with the reason.
 */
export function PostToTicks({ options, idPrefix = "social", legend = "Also post to" }: { options: SocialTickOption[]; idPrefix?: string; legend?: string }) {
  if (!options.length) return null;
  return (
    <fieldset className="space-y-3 rounded-xl border border-border p-4" data-testid="post-to-ticks">
      <legend className="px-1 text-base font-medium text-navy">{legend}</legend>
      <input type="hidden" name="socialChoice" value="1" />
      <ul className="space-y-2">
        {options.map((option) => {
          const id = `${idPrefix}-${option.channel}`;
          const noteId = option.note ? `${id}-note` : undefined;
          return (
            <li key={option.channel}>
              <label htmlFor={id} className={option.available ? "flex cursor-pointer items-center gap-3 text-sm text-foreground" : "flex items-center gap-3 text-sm text-muted-foreground"}>
                <input
                  id={id}
                  type="checkbox"
                  name="socialChannels[]"
                  value={option.channel}
                  defaultChecked={option.checked}
                  disabled={!option.available}
                  aria-describedby={noteId}
                  className="size-5 shrink-0 accent-[var(--brand-navy)]"
                />
                <span>{option.label}</span>
                {option.note ? (
                  <span id={noteId} className="text-xs text-muted-foreground">
                    ({option.note})
                  </span>
                ) : null}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
