"use client";

import { CheckCircle2, CloudDownload, RefreshCw, Trash2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { fillLabel } from "@/components/public/practice-tests/labels";
import type { SaveOfflineLabels } from "@/modules/pwa/types";

import { clearOffline, formatSavedDate, offlineSupported, parseSaved, saveOffline, savedSnapshot, subscribeSaved } from "./offline-client";

type Status = { kind: "idle" } | { kind: "saving"; done: number; total: number } | { kind: "message"; text: string };

const noop = () => () => undefined;

/**
 * Save these tools on this phone / Update / Remove saved copies. The service worker fetches the public pages without
 * cookies (public/sw.js); the saved date stays in localStorage on this device. Progress and results are announced in
 * a polite live region; every state is text, never colour alone.
 */
export function SaveOfflineButton({ paths, locale, intlLocale, labels }: { paths: readonly string[]; locale: Locale; intlLocale: string; labels: SaveOfflineLabels }) {
  const supported = useSyncExternalStore(noop, offlineSupported, () => true);
  const saved = parseSaved(useSyncExternalStore(subscribeSaved, savedSnapshot, () => null));
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const busy = status.kind === "saving";

  if (!supported) return <p className="text-sm text-muted-foreground">{labels.unsupported}</p>;

  const save = async () => {
    setStatus({ kind: "saving", done: 0, total: paths.length });
    try {
      const result = await saveOffline(paths, locale, (progress) => setStatus({ kind: "saving", ...progress }));
      const text =
        result.saved === 0
          ? labels.failed
          : result.saved < result.total
            ? fillLabel(labels.partial, { count: result.saved, total: result.total })
            : fillLabel(labels.done, { count: result.saved });
      setStatus({ kind: "message", text });
    } catch {
      setStatus({ kind: "message", text: labels.failed });
    }
  };

  const remove = async () => {
    try {
      await clearOffline();
      setStatus({ kind: "message", text: labels.removed });
    } catch {
      setStatus({ kind: "message", text: labels.failed });
    }
  };

  return (
    <div className="space-y-4" data-testid="save-offline">
      {saved ? (
        <p className="flex items-start gap-2 text-base text-foreground" data-testid="save-offline-saved">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
          <span>
            {fillLabel(labels.savedOn, { date: formatSavedDate(saved.at, intlLocale) })} {labels.mayChange}
          </span>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={save} disabled={busy} data-testid="save-offline-save">
          {saved ? <RefreshCw aria-hidden="true" /> : <CloudDownload aria-hidden="true" />}
          {saved ? labels.update : labels.save}
        </Button>
        {saved ? (
          <Button type="button" variant="outline" onClick={remove} disabled={busy} data-testid="save-offline-remove">
            <Trash2 aria-hidden="true" />
            {labels.remove}
          </Button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className="min-h-6 text-sm text-muted-foreground" data-testid="save-offline-status">
        {status.kind === "saving" ? fillLabel(labels.saving, { done: status.done, total: status.total }) : status.kind === "message" ? status.text : ""}
      </p>
      <p className="text-sm text-muted-foreground">{labels.howTo}</p>
    </div>
  );
}
