"use client";

import { Bell, BellOff, Send, Share, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { DateText } from "@/components/shared/date-text";
import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions";
import {
  phoneAlertsStatusAction,
  removePhoneAlertsDeviceAction,
  savePhoneAlertEventsAction,
  sendTestPhoneAlertAction,
  turnOffPhoneAlertsAction,
  turnOnPhoneAlertsAction,
} from "@/modules/push/staff-alerts-actions";
import type { PhoneAlertDevice } from "@/modules/push/staff-alerts";

export type PhoneAlertEventOption = { key: string; title: string; description: string };

type Status = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** VAPID public key (base64url) as bytes for pushManager.subscribe (same as the public job alerts button). */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function report(result: ActionResult<unknown>): boolean {
  if (result.ok) {
    if (result.message) toast.success(result.message);
    return true;
  }
  toast.error(result.error);
  return false;
}

/**
 * Phone alerts for one staff member: turn alerts on for this phone (the browser asks for permission only after the
 * button press), pick the events, send a test alert, turn alerts off here or on another phone. The browser's
 * subscription goes to the server through a Server Action that takes the user from the session.
 */
export function PhoneAlertsForm({
  publicKey,
  events,
  picked,
  devices,
  maxDevices,
  quietNote,
  timeZone,
}: {
  publicKey: string;
  events: PhoneAlertEventOption[];
  picked: string[];
  devices: PhoneAlertDevice[];
  maxDevices: number;
  quietNote: string | null;
  /** Viewer time zone, so the server and the browser show the same times. */
  timeZone: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [state, formAction] = useActionState(savePhoneAlertEventsAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  useEffect(() => {
    let active = true;
    (async () => {
      if (!pushSupported()) return setStatus(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setStatus("denied");
      const subscription = await currentSubscription();
      if (!subscription) return setStatus("off");
      const result = await phoneAlertsStatusAction({ endpoint: subscription.endpoint });
      if (!active) return;
      setEndpoint(subscription.endpoint);
      const id = result.ok ? (result.data?.deviceId ?? null) : null;
      setDeviceId(id);
      setStatus(id ? "on" : "off");
    })().catch(() => active && setStatus("off"));
    return () => {
      active = false;
    };
  }, []);

  const turnOn = () =>
    start(async () => {
      try {
        // Asked first, directly in the press (iOS only allows the prompt from a user gesture).
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "denied" : "off");
          return;
        }
        await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        const registration = await navigator.serviceWorker.ready;
        const subscription =
          (await registration.pushManager.getSubscription()) ??
          (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
        const json = subscription.toJSON();
        const result = await turnOnPhoneAlertsAction({
          subscription: {
            endpoint: subscription.endpoint,
            expirationTime: json.expirationTime ?? null,
            keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
          },
        });
        if (!report(result)) return;
        const check = await phoneAlertsStatusAction({ endpoint: subscription.endpoint });
        setEndpoint(subscription.endpoint);
        setDeviceId(check.ok ? (check.data?.deviceId ?? null) : null);
        setStatus("on");
        router.refresh();
      } catch {
        toast.error("Could not turn on alerts. Check your connection and try again.");
      }
    });

  const turnOff = () =>
    start(async () => {
      if (!endpoint) return;
      if (!report(await turnOffPhoneAlertsAction({ endpoint }))) return;
      setDeviceId(null);
      setStatus("off");
      router.refresh();
    });

  const test = () =>
    start(async () => {
      if (endpoint) report(await sendTestPhoneAlertAction({ endpoint }));
    });

  const removeDevice = (id: string) =>
    start(async () => {
      if (!report(await removePhoneAlertsDeviceAction({ id }))) return;
      if (id === deviceId) {
        setDeviceId(null);
        setStatus("off");
      }
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <SectionCard title="This phone" description="Alerts come to this browser on this phone or computer, even when the website is closed.">
        <div aria-live="polite" className="space-y-3">
          {status === "loading" ? <p className="text-sm text-muted-foreground">Checking this phone...</p> : null}
          {status === "unsupported" ? <p className="text-sm text-muted-foreground">This browser cannot receive alerts. Try Chrome on Android or a computer.</p> : null}
          {status === "ios-install" ? (
            <p className="flex items-start gap-2 text-sm text-foreground">
              <Share className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>On iPhone: tap Share, then Add to Home Screen. Open the website from your home screen, sign in and come back to this page (iOS 16.4 or later).</span>
            </p>
          ) : null}
          {status === "denied" ? (
            <p className="flex items-start gap-2 text-sm text-foreground">
              <BellOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>Notifications are blocked for this website. Allow them in your browser settings, then reload this page.</span>
            </p>
          ) : null}
          {status === "off" ? (
            <>
              <p className="text-sm text-foreground">Alerts are off on this phone. Your browser will ask for permission when you press the button.</p>
              <Button type="button" onClick={turnOn} disabled={busy} data-testid="phone-alerts-on">
                <Bell aria-hidden="true" />
                {busy ? "Turning on..." : "Turn on alerts on this phone"}
              </Button>
            </>
          ) : null}
          {status === "on" ? (
            <>
              <p className="flex items-center gap-2 text-sm text-foreground">
                <Bell className="size-4 text-teal-strong" aria-hidden="true" />
                Alerts are on for this phone.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={test} disabled={busy} data-testid="phone-alerts-test">
                  <Send aria-hidden="true" />
                  Send a test alert
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={turnOff} disabled={busy} data-testid="phone-alerts-off">
                  <BellOff aria-hidden="true" />
                  Turn off on this phone
                </Button>
              </div>
            </>
          ) : null}
          {quietNote ? <p className="text-xs text-muted-foreground">{quietNote}</p> : null}
        </div>
      </SectionCard>

      <SectionCard title="What to alert me about" description="These choices apply to all your phones. Alerts show the kind of event and its reference code only, never a name or phone number.">
        <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="phone-alerts-events">
          <FormErrorAlert state={state} />
          <fieldset className="space-y-3">
            <legend className="sr-only">Events</legend>
            {events.map((event) => (
              <label key={event.key} className="flex items-start gap-3 text-sm text-foreground">
                <input type="checkbox" name="events[]" value={event.key} defaultChecked={picked.includes(event.key)} className="mt-0.5 size-4 accent-teal" />
                <span>
                  <span className="block font-medium">{event.title}</span>
                  <span className="block text-muted-foreground">{event.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <SubmitButton size="sm">Save choices</SubmitButton>
        </form>
      </SectionCard>

      <SectionCard title="Your phones" description={`Up to ${maxDevices} ${maxDevices === 1 ? "phone" : "phones"}. Turning alerts on on one more phone stops them on the phone turned on longest ago.`}>
        {devices.length === 0 ? (
          <p className="text-sm text-muted-foreground">No phone gets your alerts yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {devices.map((device) => (
              <li key={device.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <span className="flex items-start gap-3">
                  <Smartphone className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="text-sm">
                    <span className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                      {device.service}
                      {device.id === deviceId ? (
                        <StatusBadge tone="brand" size="sm" dot={false}>
                          This phone
                        </StatusBadge>
                      ) : null}
                      {device.failureCount ? (
                        <StatusBadge tone="warning" size="sm">
                          Last alert failed
                        </StatusBadge>
                      ) : null}
                    </span>
                    <span className="block text-muted-foreground">
                      Added <DateText value={device.addedAt} timeZone={timeZone} />
                      {device.lastSuccessAt ? (
                        <>
                          {" "}
                          · last alert <DateText value={device.lastSuccessAt} mode="datetime" timeZone={timeZone} />
                        </>
                      ) : null}
                    </span>
                  </span>
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => removeDevice(device.id)} disabled={busy} aria-label={`Stop alerts on ${device.service}${device.id === deviceId ? " (this phone)" : ""}`} data-testid={`phone-alerts-remove-${device.id}`}>
                  Stop alerts
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
