import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, History, SearchX } from "lucide-react";

import { ActionForm } from "@/components/admin/action-form";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect, SearchInput } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { ALWAYS_ON, FEATURE_AREA_IDS, FEATURE_AREAS, FEATURE_META } from "@/config/feature-meta";
import type { FeatureKey } from "@/config/features";
import { env } from "@/lib/env";
import { sp as firstParam, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { getSetting, listFeatureFlags } from "@/modules/settings";

import { SETTINGS_CRUMB, SettingsNav } from "../_components/settings-nav";
import { saveOffMessageAction } from "./actions";
import { AreaActions } from "./_components/area-actions";
import { FlagRow, type FlagState } from "./_components/flag-row";
import { featureControls, searchText } from "./_lib/controls";
import { modulesFilterSchema, userNames } from "./_lib/queries";

export const metadata: Metadata = { title: "Modules and feature flags" };

const SHOW_OPTIONS = [{ value: "off", label: "Only switched off" }];

export default async function ModulesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("settings.view");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const canEdit = staffCan(ctx, "settings.flags");
  const params = await searchParams;
  const filter = modulesFilterSchema.parse({ q: firstParam(params, "q"), show: firstParam(params, "show") });
  const [flags, offMessage] = await Promise.all([listFeatureFlags(), getSetting("features.off_message")]);
  const names = await userNames(flags.map((f) => f.updatedByUserId));
  const byKey = new Map<FeatureKey, FlagState>(flags.map((f) => [f.key, f]));
  const controls = featureControls();
  const needle = filter.q?.toLowerCase();
  const filtered = Boolean(needle || filter.show);
  const matches = (key: FeatureKey) => (!needle || searchText(key).includes(needle)) && (filter.show !== "off" || !byKey.get(key)?.effective);

  const areas = FEATURE_AREA_IDS.map((area) => {
    const all = flags.filter((f) => FEATURE_META[f.key].area === area);
    return { area, all, shown: all.filter((f) => matches(f.key)), onCount: all.filter((f) => f.effective).length };
  }).filter((a) => a.shown.length);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Modules and feature flags"
        description="Switch portals, pages, tools, background tasks and notifications on or off without a code change. A switch also counts as off while a switch it needs is off."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, SETTINGS_CRUMB, { label: "Modules" }]}
        actions={{ label: "Change history", href: "/admin/settings/modules/history", icon: <History aria-hidden />, variant: "outline" }}
      />
      <SettingsNav />
      {!canEdit ? <p className="text-sm text-muted-foreground">You can view modules. Changing them needs the “Toggle modules and feature flags” permission.</p> : null}

      <FilterScope>
        <FilterBar paramKeys={["q", "show"]} label="Find switches" search={<SearchInput label="Search switches" placeholder="Name, page, menu link, task or key" />}>
          <FilterSelect param="show" label="Show" allLabel="All switches" options={SHOW_OPTIONS} />
        </FilterBar>
        <FilterPendingRegion className="mt-4 space-y-6">
          {areas.length ? (
            areas.map(({ area, all, shown, onCount }) => (
              <SectionCard
                key={area}
                id={`area-${area}`}
                title={FEATURE_AREAS[area].label}
                description={`${FEATURE_AREAS[area].description} ${onCount} of ${all.length} on.`}
                action={canEdit ? <AreaActions area={area} flags={all} byKey={byKey} /> : undefined}
                flush
              >
                <details open className="group border-t">
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-2.5 text-sm font-medium text-teal-strong hover:bg-surface-subtle [&::-webkit-details-marker]:hidden">
                    <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
                    {filtered ? `${shown.length} of ${all.length} switches match` : `${all.length} switches`}
                    <span className="sr-only"> in {FEATURE_AREAS[area].label} (show or hide)</span>
                  </summary>
                  <ul className="divide-y border-t">
                    {shown.map((flag) => (
                      <FlagRow
                        key={flag.key}
                        flag={flag}
                        byKey={byKey}
                        controls={controls.get(flag.key)!}
                        changedBy={flag.updatedByUserId ? (names.get(flag.updatedByUserId) ?? null) : null}
                        canEdit={canEdit}
                        timeZone={timeZone}
                      />
                    ))}
                  </ul>
                </details>
              </SectionCard>
            ))
          ) : (
            <EmptyState icon={<SearchX />} title="No switches match" description="Try another word, or show all switches." />
          )}
        </FilterPendingRegion>
      </FilterScope>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Message for switched-off services"
          description="Shown when someone sends a form for a service that is switched off. Pages of a switched-off service show Page not found."
        >
          {canEdit ? (
            <ActionForm
              action={saveOffMessageAction}
              fields={[{ name: "message", label: "Message", kind: "textarea", rows: 3, required: true, defaultValue: offMessage, hint: "Up to 200 characters." }]}
              submitLabel="Save message"
            />
          ) : (
            <p className="text-sm text-foreground">{offMessage}</p>
          )}
        </SectionCard>
        <SectionCard title="Always on (core and legal)" description="These pages never sit behind a switch, so people can always reach them.">
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {ALWAYS_ON.map((p) => (
              <li key={p.href}>
                <Link href={p.href} className="text-teal-strong underline-offset-2 hover:underline">
                  {p.label}
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}
