/**
 * Public website new look (switch `site.new_look`, Settings, Modules), client-safe class strings.
 *
 * The public layout root has `.pub-site` only while the switch is on. Every class here starts from the previous
 * look's classes and adds the new look only inside that scope (Tailwind `in-[.pub-site]:`), so with the switch
 * off the shared cards and pills look exactly as before, in server and client components alike.
 */

/** Card with the 16px radius (previous look `card-surface rounded-2xl`). */
export const CARD = "card-surface rounded-2xl in-[.pub-site]:pub-card";

/** Card with the 24px radius (previous look `card-surface rounded-3xl`). */
export const CARD_LARGE = "card-surface rounded-3xl in-[.pub-site]:pub-card";

/** Pills step up 1px on hover and press back on click, on the new look only (static for reduced motion). */
export const PRESS = "in-[.pub-site]:hover:-translate-y-px in-[.pub-site]:active:translate-y-0 in-[.pub-site]:motion-reduce:hover:translate-y-0";

/** Buttons that only changed colour on hover before: the new look also animates the step and presses in. */
export const BUTTON_MOTION = `in-[.pub-site]:transition-[background-color,border-color,transform] in-[.pub-site]:active:scale-[0.98] in-[.pub-site]:motion-reduce:active:scale-100 ${PRESS}`;

/** Hover hairline of white pills: the new look's token (the previous look used #c9cdd5). */
export const HOVER_LINE = "hover:border-[#c9cdd5] in-[.pub-site]:hover:border-[var(--pub-line-strong)]";
