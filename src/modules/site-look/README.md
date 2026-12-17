# site-look: Website look (colour preset, uploaded logo, homepage order)

Admin page: `/admin/content/look` (content.view; changes content.publish; a logo upload also media.manage).

## Switches (Settings, Modules)

| Key | Off |
|---|---|
| `site.look_controls` (parent) | the page is "not found"; the website shows the standard colours, logo and order |
| `site.theme_presets` | no preset class: the standard colours |
| `site.custom_logo` | the standard SVG logo (`src/components/brand/logo.tsx`) |
| `site.home_layout` | the homepage keeps its own order |

Saved choices are kept while a switch is off. Pages `requireFeature`, actions `assertFeature`, `getSiteLook()` checks
every switch (enabledFeatures applies the parent).

## Settings

`site.theme_preset` ("standard"), `site.logo_media_id` (""), `site.logo_alt` ("" = the business name) in the group
"Website look"; `site.home_layout` ({ order, hidden }) in "Homepage layout". All are saved only by this module's
actions (the Website look group has a choice, not a text).

## Public API

| File | Exports |
|---|---|
| `presets.ts` (client-safe) | `THEME_PRESETS`, `ThemePresetKey`, `THEME_PRESET_KEYS`, `isThemePresetKey`, `themePreset`, `themePresetClass`, `contrastRatio`, `presetChecks`, `presetSelectable`, `formatRatio` |
| `layout.ts` (client-safe) | `HOME_BLOCKS` (key, label, CMS sections, switches), `HOME_BLOCK_KEYS`, `normalizeHomeLayout`, `homeLayoutRows`, `arrangeHomeBlocks(blocks, setting)` (in place) |
| `types.ts` (client-safe) | `SiteLogoData`, `SiteLook`, `SITE_LOOK_ADMIN_PATH` |
| `queries.ts` | `getSiteLook()` (cached per request; `{ presetClass, logo, homeLayout }`, each null while off), `getSiteLookAdmin()`, re-export of `arrangeHomeBlocks` |
| `service.ts` | `saveThemePreset`, `saveSiteLogo`, `removeSiteLogo`, `saveHomeLayout` (audit `site_look.preset_saved`, `site_look.logo_set`, `site_look.logo_alt_saved`, `site_look.logo_removed`, `site_look.home_layout_saved`) |
| `actions.ts` | `saveThemePresetAction`, `saveSiteLogoAction`, `removeSiteLogoAction`, `saveHomeLayoutAction` (revalidate the whole public site) |

## How it works

- **Colours.** `src/app/(public)/theme-presets.css` has one `.theme-<key>` class per non-standard preset that re-tints
  the accent tokens of `globals.css` (`--brand-teal*`, `--accent-*`, `--brand-gold*`,
  `--pub-on-ink-accent`, `--ring`). The public layout root gets the class; `:root:has(.theme-<key>)` carries it to
  menus and dialogs portalled outside the root. Portals and the Command Centre never get it. The CSS values must
  match `THEME_PRESETS`. Contrast figures are computed (`presetChecks`), and a preset that fails a check cannot be
  chosen (the save action checks it again); the standard set is today's look and shows its real figures.
- **Logo.** An upload (purpose `cms_media`) becomes a public media library item without people, with the text
  alternative, and is recorded as used (`media_usages`, entity `site_look`, fixed id, field `logo`) so it cannot be
  deleted while it is the logo. `getSiteLook()` resolves it with `resolvePublicAssets`, so an archived, internal or
  unsafe item silently falls back to the standard logo. `<SiteLogo>` (`src/components/brand/site-logo.tsx`) draws it.
  Removing the logo keeps the image in the library.
- **Homepage order.** Orders and hides the rendered homepage blocks (`HOME_BLOCKS`). It never shows a block that a
  switch or Content > Homepage hides, or that has nothing in it. Hero, latest requirements, banners, destination
  rails, closing band and contact band are fixed. The standard order is saved as an empty order, so the page keeps
  its own order (content sections follow Content > Homepage) and only the hidden blocks apply.

## Privacy

No personal data: colours, one media item id, one text and a list of section keys.
