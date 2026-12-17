"use client";

import { Share2 } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

const noopSubscribe = () => () => {};

function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [new File([""], "card.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

async function loadCard(imageUrl: string, fileName: string): Promise<File> {
  const response = await fetch(imageUrl, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new Error(`The job card could not be loaded (${response.status}).`);
  return new File([await response.blob()], fileName, { type: "image/png" });
}

type ShareCardButtonProps = { imageUrl: string; fileName: string; title: string; sizeLabel: string };

/**
 * Share a job card picture through the device's share sheet (phones that can share files). Hidden where the device
 * cannot share files: Download is the fallback next to it. The picture is fetched when the person reaches for the
 * button, so the share still runs within the tap.
 */
export function ShareCardButton({ imageUrl, fileName, title, sizeLabel }: ShareCardButtonProps) {
  const supported = useSyncExternalStore(noopSubscribe, canShareFiles, () => false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<Promise<File> | null>(null);

  const prefetch = (): Promise<File> => {
    if (!fileRef.current) {
      const pending = loadCard(imageUrl, fileName);
      fileRef.current = pending;
      pending.catch(() => {
        if (fileRef.current === pending) fileRef.current = null;
      });
    }
    return fileRef.current;
  };

  if (!supported) return null;

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await prefetch();
      if (!navigator.canShare({ files: [file] })) {
        toast.error("This device cannot share the picture. Use Download instead.");
        return;
      }
      await navigator.share({ files: [file], title });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "AbortError") return;
      if (name === "NotAllowedError") {
        toast.info("The job card is ready. Tap Share again to send it.");
        return;
      }
      toast.error("The job card could not be shared. Use Download instead.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button type="button" variant="outline" onPointerDown={() => void prefetch()} onFocus={() => void prefetch()} onClick={share} disabled={busy} aria-busy={busy || undefined} data-testid={`job-card-share-${sizeLabel.toLowerCase()}`}>
      <Share2 aria-hidden="true" />
      Share {sizeLabel.toLowerCase()}
    </Button>
  );
}
