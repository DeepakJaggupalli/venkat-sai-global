"use client";

import { Maximize2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DisplayModel } from "@/modules/walkin-queue/rules";

import { fillLabel, type DisplayLabels, type DisplayWords } from "./labels";

type Status = "ok" | "stopped" | "offline";
type Serving = DisplayModel["nowServing"][number];

const LANGS = ["en", "hi", "te"] as const;
/** A new call stays highlighted this long. */
const HIGHLIGHT_MS = 10_000;
/** After an error the screen asks again less often. */
const BACKOFF_MS = 30_000;

const callKey = (s: Serving) => `${s.number}|${s.counter}|${s.callCount}|${s.calledAt}`;

/** One label in the three languages, English first and largest. */
function Trilingual({ labels, pick, className }: { labels: DisplayLabels; pick: (w: DisplayWords) => string; className?: string }) {
  return (
    <span className={cn("flex flex-wrap items-baseline gap-x-4 gap-y-1", className)}>
      {LANGS.map((l, i) => (
        <span key={l} lang={l} className={i === 0 ? undefined : "text-[0.7em] font-medium text-muted-foreground"}>
          {pick(labels[l])}
        </span>
      ))}
    </span>
  );
}

/** Two short tones (Web Audio API: no sound file). Only after the Start display click, as browsers require. */
function chime(context: AudioContext | null): void {
  if (!context) return;
  const start = context.currentTime;
  for (const [offset, frequency] of [
    [0, 880],
    [0.25, 660],
  ] as const) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.3, start + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.22);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start + offset);
    oscillator.stop(start + offset + 0.24);
  }
}

/**
 * The waiting-room screen: Now serving (number and counter) and Next (numbers), labels in English, Hindi and Telugu
 * together, nothing personal. Polls the display route (paused while the tab is hidden, slower after errors); a new
 * call is highlighted, announced politely to screen readers and, after Start display, chimes. Start display also asks
 * for full screen and keeps the screen awake where the browser allows it.
 */
export function QueueDisplay({ apiPath, initial, labels, pollMs }: { apiPath: string; initial: DisplayModel; labels: DisplayLabels; pollMs: number }) {
  const [model, setModel] = useState(initial);
  const [status, setStatus] = useState<Status>("ok");
  const [started, setStarted] = useState(false);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [announcement, setAnnouncement] = useState<Serving | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);
  const seen = useRef(new Set(initial.nowServing.map(callKey)));

  const apply = useCallback((next: DisplayModel) => {
    const added = next.nowServing.filter((s) => !seen.current.has(callKey(s)));
    seen.current = new Set(next.nowServing.map(callKey));
    setModel(next);
    if (!added.length) return;
    const keys = new Set(added.map(callKey));
    setFresh(keys);
    setAnnouncement(added[0]!);
    chime(audio.current);
    window.setTimeout(() => setFresh((current) => (current === keys ? new Set() : current)), HIGHLIGHT_MS);
  }, []);

  useEffect(() => {
    if (status === "stopped") return;
    let timer: number | undefined;
    let cancelled = false;
    const controller = new AbortController();
    const tick = async () => {
      let delay = pollMs;
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(apiPath, { cache: "no-store", signal: controller.signal });
          if (response.status === 404) {
            if (!cancelled) setStatus("stopped");
            return;
          }
          if (!response.ok) throw new Error(`status ${response.status}`);
          const next = (await response.json()) as DisplayModel;
          if (cancelled) return;
          apply(next);
          setStatus("ok");
        } catch {
          if (cancelled) return;
          setStatus("offline");
          delay = BACKOFF_MS;
        }
      }
      if (!cancelled) timer = window.setTimeout(tick, delay);
    };
    timer = window.setTimeout(tick, pollMs);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [apiPath, pollMs, apply, status]);

  // Keep the screen awake while the display runs (asked again when the tab comes back).
  useEffect(() => {
    if (!started) return;
    const request = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } };
        if (document.visibilityState === "visible" && nav.wakeLock) wakeLock.current = await nav.wakeLock.request("screen");
      } catch {
        // Not allowed (battery saver, old browser): the TV's own settings keep it on.
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      void wakeLock.current?.release().catch(() => undefined);
    };
  }, [started]);

  const start = () => {
    const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Context && !audio.current) audio.current = new Context();
    void audio.current?.resume();
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
    setStarted(true);
  };

  const closed = model.closed;
  return (
    <div className="flex min-h-dvh flex-col gap-8 p-6 lg:p-10" data-testid="queue-display" data-status={closed ? "closed" : status}>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-heading text-sm font-semibold tracking-wide text-muted-foreground uppercase">Venkat Sai Global</p>
          <h1 className="font-display text-3xl text-foreground lg:text-5xl">{model.title ?? model.venue}</h1>
          {model.title ? <p className="text-lg text-muted-foreground">{model.venue}</p> : null}
        </div>
        {!started ? (
          <div className="flex flex-col items-end gap-1">
            <Button type="button" size="lg" className="min-h-12 text-base" onClick={start} data-testid="start-display">
              <Maximize2 aria-hidden="true" />
              <Trilingual labels={labels} pick={(w) => w.start} />
            </Button>
            <p className="text-sm text-muted-foreground">
              <Trilingual labels={labels} pick={(w) => w.startHint} className="flex-col items-end" />
            </p>
          </div>
        ) : null}
      </header>

      {status === "stopped" ? (
        <StateMessage labels={labels} pick={(w) => w.stopped} testId="display-stopped" />
      ) : closed ? (
        <StateMessage labels={labels} pick={(w) => w.closed} testId="display-closed" />
      ) : (
        <div className="grid flex-1 gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section aria-labelledby="now-serving" className="space-y-4">
            <h2 id="now-serving" className="font-heading text-2xl font-bold text-foreground lg:text-4xl">
              <Trilingual labels={labels} pick={(w) => w.nowServing} />
            </h2>
            {model.nowServing.length ? (
              <ul className="space-y-4" data-testid="now-serving">
                {model.nowServing.map((s) => (
                  <li
                    key={s.counter}
                    data-testid="serving-row"
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-4 rounded-2xl border-4 bg-white px-6 py-4",
                      fresh.has(callKey(s)) ? "border-teal motion-safe:animate-pulse" : "border-border",
                    )}
                  >
                    <span className="font-heading text-[clamp(4rem,12vw,12rem)] leading-none font-extrabold text-foreground tabular-nums">{s.number}</span>
                    <span className="font-heading text-[clamp(2rem,5vw,5rem)] leading-tight font-bold text-foreground">{s.counter}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-2xl text-muted-foreground">
                <Trilingual labels={labels} pick={(w) => w.none} />
              </p>
            )}
          </section>
          <section aria-labelledby="next-numbers" className="space-y-4">
            <h2 id="next-numbers" className="font-heading text-2xl font-bold text-foreground lg:text-4xl">
              <Trilingual labels={labels} pick={(w) => w.next} />
            </h2>
            {model.next.length ? (
              <ol className="flex flex-wrap gap-4" data-testid="next-numbers">
                {model.next.map((n) => (
                  <li key={n} className="min-w-28 rounded-2xl bg-surface-subtle px-5 py-3 text-center font-heading text-[clamp(2.5rem,5vw,5rem)] leading-none font-bold text-foreground tabular-nums">
                    {n}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-2xl text-muted-foreground">
                <Trilingual labels={labels} pick={(w) => w.noneWaiting} />
              </p>
            )}
          </section>
        </div>
      )}

      {status === "offline" ? (
        <p className="rounded-xl bg-warning-soft px-4 py-2 text-warning-strong" role="status">
          <Trilingual labels={labels} pick={(w) => w.offline} className="flex-col items-start" />
        </p>
      ) : null}
      <div className="sr-only" aria-live="polite" data-testid="display-announcement">
        {announcement
          ? LANGS.map((l) => (
              <p key={l} lang={l}>
                {fillLabel(labels[l].called, { number: announcement.number, counter: announcement.counter })}
              </p>
            ))
          : null}
      </div>
      <footer className="mt-auto border-t border-border pt-4 text-lg font-medium text-foreground">
        <Trilingual labels={labels} pick={(w) => w.noFees} className="flex-col items-start" />
      </footer>
    </div>
  );
}

function StateMessage({ labels, pick, testId }: { labels: DisplayLabels; pick: (w: DisplayWords) => string; testId: string }) {
  return (
    <div className="flex flex-1 items-center justify-center" data-testid={testId}>
      <p className="max-w-4xl text-center font-heading text-3xl font-bold text-foreground lg:text-5xl">
        <Trilingual labels={labels} pick={pick} className="flex-col items-center" />
      </p>
    </div>
  );
}
