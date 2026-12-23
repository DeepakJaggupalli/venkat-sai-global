# Switched-off notices

Page bodies shown while an area's own switch (Settings, Modules) is off. Nothing is deleted; the shell, menu and
breadcrumbs stay. Each area's layout checks its switch before any data is read:

```tsx
if (await featureOff("admin.training")) return <AreaSwitchedOff feature="admin.training" />;
```

- `area-switched-off.tsx`: Command Centre and org portals (English). In the Command Centre, staff holding
  `settings.flags` get a link to Settings, Modules. In org portals pass `portalHome`: the `features.off_message`
  setting text and a link to the portal home.
- `talent-switched-off.tsx`: People Portal (`worker-switched-off`, en/hi/te).
- `action-guard.ts`: `switchedOffResult()` for plain Server Actions that return an ActionResult themselves (the
  same refusal as `assertFeature`).
- `billing-switch.ts` / `billing-off.ts`: the portal Billing switch per organisation type, and the check for the
  shared `/billing` pages (organisation members only; staff and individual buyers are never affected).

Not the same as `components/admin/feature-off-notice.tsx`: that one tells staff a website or portal part is off while
they can still work on the page.

The Hindi and Telugu texts in `src/i18n/messages/{hi,te}/worker-switched-off.json` need a native speaker's review.
