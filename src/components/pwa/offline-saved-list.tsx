"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { fillLabel } from "@/components/public/practice-tests/labels";
import { OFFLINE_CACHE, OFFLINE_SAVED_HEADER } from "@/modules/pwa/constants";
import type { OfflineLink, OfflineListLabels } from "@/modules/pwa/types";

import { formatSavedDate, offlineSupported } from "./offline-client";

/** Saved date of each page in the offline cache (null = not saved); `null` map while unknown or unsupported. */
async function readSavedDates(links: readonly OfflineLink[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (!(await caches.has(OFFLINE_CACHE))) return out;
  const cache = await caches.open(OFFLINE_CACHE);
  for (const link of links) {
    const hit = (await cache.match(link.path, { ignoreVary: true })) ?? (await cache.match(link.path, { ignoreVary: true, ignoreSearch: true }));
    out.set(link.path, hit ? (hit.headers.get(OFFLINE_SAVED_HEADER) ?? "") : null);
  }
  return out;
}

/**
 * /offline: the pages saved on this phone with the date each was saved, read from Cache Storage on the device. The
 * server renders every page that can be saved (so the list works before scripts load); once the cache is read only the
 * saved ones stay.
 */
export function OfflineSavedList({ links, intlLocale, labels }: { links: readonly OfflineLink[]; intlLocale: string; labels: OfflineListLabels }) {
  const [state, setState] = useState<{ kind: "loading" } | { kind: "unsupported" } | { kind: "ready"; dates: Map<string, string | null> }>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    const read = offlineSupported() ? readSavedDates(links) : Promise.resolve(null);
    read
      .then((dates) => {
        if (active) setState(dates ? { kind: "ready", dates } : { kind: "unsupported" });
      })
      .catch(() => {
        if (active) setState({ kind: "unsupported" });
      });
    return () => {
      active = false;
    };
  }, [links]);

  const shown = state.kind === "ready" ? links.filter((link) => state.dates.get(link.path) != null) : links;

  return (
    <div className="space-y-4" data-testid="offline-saved-list">
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {state.kind === "loading" ? labels.loading : state.kind === "unsupported" ? labels.unsupported : shown.length === 0 ? labels.none : ""}
      </p>
      {shown.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map((link) => {
            const date = state.kind === "ready" ? state.dates.get(link.path) : null;
            return (
              <li key={link.path} className="rounded-2xl border border-border bg-white p-4">
                <Link href={link.path} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                  {link.title}
                </Link>
                {date ? (
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-teal-strong" />
                    {fillLabel(labels.savedOn, { date: formatSavedDate(date, intlLocale) })}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
