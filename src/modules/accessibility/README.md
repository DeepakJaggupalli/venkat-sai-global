# accessibility

Accessibility bar on the public website and in the People Portal: larger text, high contrast and simple reading
mode, remembered per device. No schema, no server action, no permission: the choice lives only in the visitor's
`vsg_a11y` preference cookie (set when they choose, deleted by Reset or by going back to the standard look; nothing
is stored on our side, no analytics).

## Switches and settings

| Key | What it controls |
|---|---|
| `a11y.bar` | Master switch. Off: no bar anywhere and the standard look (a saved cookie is ignored). |
| `site.a11y_bar` | The bar above the public header (`src/app/(public)/layout.tsx`). |
| `talent.a11y_bar` | The bar at the top of People Portal pages (`banner` of the talent `PortalShell`). |
| `a11y.text_size`, `a11y.high_contrast`, `a11y.simple_reading` | Each choice. Off: hidden and ignored even when the cookie has it. All three off = no bar. |
| `a11y.largest_text_percent` (setting, 110..150, default 125) | Root font size of "Larger"; "Large" is half way. Rounded to a 5% step. |
| `a11y.remember_days` (setting, 30..730, default 365) | Cookie lifetime. |

## Public API

- `prefs.ts` (client-safe, pure): `A11Y_COOKIE`, `A11Y_TEXT_SIZES`, `parseA11yPrefs(raw)` (strict: anything but
  `t[012]c[01]r[01]` is the standard look), `serializeA11yPrefs`, `isDefaultA11yPrefs`, `effectiveA11yPrefs(prefs, parts)`,
  `largestTextPercent(setting)`, `textPercent(size, largest)`, `rememberSeconds(setting)`.
- `settings.ts` (server-only): `getA11yBarConfig(surface)` returns the parts that are on, the saved choice, the
  largest text percent and the cookie lifetime, or null while the bar is off for that surface.
- `i18n.ts` (server-only): `getA11yBarLabels()` in the saved People Portal language (namespace `a11y-bar`, en / hi /
  te; Odia and Arabic visitors see English). Not a Website text scope.
- Component: `<A11yBar surface="public" | "talent" />` (`src/components/a11y/a11y-bar.tsx`).

## How the look changes

The bar's root carries `data-a11y-text` (percent), `data-a11y-contrast`, `data-a11y-reading` only while a choice is
on. `src/components/a11y/a11y.css` uses `html:root:has([data-a11y-...])`, so the whole page (and dialogs portalled to
`<body>`) follows without touching the root layout, and nothing changes while no choice is on. The server renders
the saved choice, so the first paint is already right; the client updates the attributes at once and writes the
cookie (no reload). Pages must keep using rem units, no fixed pixel font sizes and no colour-only signals.

## Owner review

Developer Hindi and Telugu in `src/i18n/messages/{hi,te}/a11y-bar.json` need a native-speaker review.
