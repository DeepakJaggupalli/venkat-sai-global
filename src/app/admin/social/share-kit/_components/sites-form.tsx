"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";

import { fieldErrorsFor, FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveShareSitesAction } from "@/modules/share-kit/actions";
import { NEW_SHARE_SITE_TEXT, SHARE_IMAGE_LABELS, SHARE_IMAGE_SIZES, SHARE_SITE_LIMITS, SHARE_TEXT_PLACEHOLDERS, shareSiteKeyFromName, type ShareImageSize, type ShareSite } from "@/modules/share-kit/sites";

const SELECT =
  "h-9 w-full rounded-md border border-input bg-white px-2 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

/**
 * The share kit sites: switch each on or off, put them in order and change the name, posting page, text and picture
 * size. Custom sites can be added and removed; built-in ones only switched off. Saved as one list (settings.manage);
 * read-only otherwise.
 */
export function ShareSitesForm({ initial, canManage }: { initial: readonly ShareSite[]; canManage: boolean }) {
  const router = useRouter();
  const id = useId();
  const [sites, setSites] = useState<ShareSite[]>(() => initial.map((s) => ({ ...s })));
  const [newName, setNewName] = useState("");
  const [state, formAction] = useActionState(saveShareSitesAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  const update = (key: string, patch: Partial<ShareSite>) => setSites((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const move = (index: number, by: -1 | 1) =>
    setSites((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });
  const newKey = newName.trim() ? shareSiteKeyFromName(newName, sites.map((s) => s.key)) : null;
  const canAdd = canManage && Boolean(newKey) && sites.length < SHARE_SITE_LIMITS.sites;
  const add = () => {
    if (!newKey) return;
    setSites((prev) => [...prev, { key: newKey, name: newName.trim().slice(0, SHARE_SITE_LIMITS.name), postUrl: "", text: NEW_SHARE_SITE_TEXT, image: "square", enabled: true, builtIn: false }]);
    setNewName("");
  };
  const payload = sites.map(({ key, name, postUrl, text, image, enabled }) => ({ key, name, postUrl, text, image, enabled }));

  return (
    <form action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="share-sites-form">
      <input type="hidden" name="sites:json" value={JSON.stringify(payload)} />
      <FormErrorAlert state={state} />
      <p className="text-sm text-muted-foreground">
        Texts can use {SHARE_TEXT_PLACEHOLDERS.join(" ")}. A line whose placeholders are empty is left out. The no-fee line is always added, and so is the link. In a posting page, {"{text}"} is replaced by the ready text (as in the WhatsApp ones).
      </p>

      <ol className="space-y-3" aria-label="Share kit sites in order">
        {sites.map((site, i) => {
          const base = `${id}-${site.key}`;
          const err = (field: string) => fieldErrorsFor(state, `sites.${i}.${field}`);
          const hasErrors = ["key", "name", "postUrl", "text", "image"].some((f) => err(f));
          return (
            <li key={site.key} className="rounded-lg border border-border bg-white p-3" data-testid={`share-site-row-${site.key}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-6 text-sm tabular-nums text-muted-foreground">{i + 1}.</span>
                <div className="flex items-center gap-2">
                  <Switch id={`${base}-on`} checked={site.enabled} onCheckedChange={(on) => update(site.key, { enabled: on })} disabled={!canManage} data-testid={`share-site-on-${site.key}`} />
                  <Label htmlFor={`${base}-on`} className="font-medium text-foreground">
                    {site.name || "New site"}
                  </Label>
                </div>
                <StatusBadge tone={site.enabled ? "success" : "neutral"} size="sm">
                  {site.enabled ? "On" : "Off"}
                </StatusBadge>
                {site.builtIn ? null : (
                  <StatusBadge tone="info" size="sm">
                    Your site
                  </StatusBadge>
                )}
                {canManage ? (
                  <span className="ml-auto flex gap-1">
                    <Button type="button" variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${site.name || "this site"} up`}>
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === sites.length - 1} aria-label={`Move ${site.name || "this site"} down`}>
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    {site.builtIn ? null : (
                      <Button type="button" variant="ghost" size="icon" onClick={() => setSites((prev) => prev.filter((s) => s.key !== site.key))} aria-label={`Remove ${site.name || "this site"}`}>
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                  </span>
                ) : null}
              </div>

              <details className="group mt-2" open={hasErrors || !site.postUrl ? true : undefined}>
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-teal-strong md:min-h-0">Name, posting page, text and picture size</summary>
                <div className="grid gap-3 pt-2 md:grid-cols-2">
                  <FormField label="Name" id={`${base}-name`} errors={err("name") ?? err("key")} required>
                    <Input value={site.name} onChange={(e) => update(site.key, { name: e.target.value })} maxLength={SHARE_SITE_LIMITS.name} disabled={!canManage} />
                  </FormField>
                  <FormField label="Picture size" id={`${base}-image`} errors={err("image")}>
                    <select value={site.image} onChange={(e) => update(site.key, { image: e.target.value as ShareImageSize })} className={SELECT} disabled={!canManage}>
                      {SHARE_IMAGE_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {SHARE_IMAGE_LABELS[size]}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Posting page" id={`${base}-url`} errors={err("postUrl")} required hint="Check it and change it to the page you post from (https only)." className="md:col-span-2">
                    <Input type="url" inputMode="url" value={site.postUrl} onChange={(e) => update(site.key, { postUrl: e.target.value.trim() })} maxLength={SHARE_SITE_LIMITS.postUrl} placeholder="https://" disabled={!canManage} />
                  </FormField>
                  <FormField label="Text" id={`${base}-text`} errors={err("text")} required hint={`${site.text.length} of ${SHARE_SITE_LIMITS.text} characters.`} className="md:col-span-2">
                    <Textarea value={site.text} onChange={(e) => update(site.key, { text: e.target.value })} maxLength={SHARE_SITE_LIMITS.text} rows={8} className="field-sizing-fixed min-h-40 font-mono text-sm" disabled={!canManage} />
                  </FormField>
                </div>
              </details>
            </li>
          );
        })}
      </ol>

      {canManage ? (
        <>
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-border p-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor={`${id}-new`}>Add a site</Label>
              <Input
                id={`${id}-new`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (canAdd) add();
                  }
                }}
                maxLength={SHARE_SITE_LIMITS.name}
                placeholder="e.g. Gulf welders Facebook group"
                data-testid="share-site-new-name"
              />
            </div>
            <Button type="button" variant="outline" onClick={add} disabled={!canAdd} data-testid="share-site-add">
              <Plus aria-hidden="true" />
              Add site
            </Button>
          </div>
          <SubmitButton pendingLabel="Saving…" data-testid="share-sites-save">
            Save sites
          </SubmitButton>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">You can view the sites. Changing them needs the permission to manage settings.</p>
      )}
    </form>
  );
}
