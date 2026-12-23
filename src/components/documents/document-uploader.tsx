"use client";

import { CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";

import { formatLabel } from "@/components/messages/labels";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/lib/actions";
import { cn } from "@/lib/utils";

import { shrinkImageIfNeeded } from "./shrink-image";
import { DocumentScan } from "@/components/doc-scanner/document-scan";
import { acceptsPdf, type ScannerConfig } from "@/modules/doc-scanner/types";

export type DocumentKindOption = { value: string; label: string; hint?: string };

/** Every visible word of the uploader. Placeholders in braces are filled here. */
export type DocumentUploaderLabels = {
  kind: string;
  file: string;
  /** "{types}, one file at a time, up to {mb} MB…" */
  hint: string;
  submit: string;
  busy: string;
  chooseFile: string;
  /** "{mb}" */
  tooLargePhoto: string;
  /** "{mb}" */
  tooLarge: string;
  failed: string;
  offline: string;
  /** "{kind} uploaded: {file}" (the kind is shown in medium weight). */
  uploaded: string;
  /** Shown instead of the server's English text when the signed link has expired (HTTP 410). */
  expired?: string;
};

/** English (the public upload page and the Command Centre). The People Portal passes the worker's language. */
export const DOCUMENT_UPLOADER_EN: DocumentUploaderLabels = {
  kind: "Type of document",
  file: "File",
  hint: "{types}, one file at a time, up to {mb} MB. Large photos are made smaller automatically.",
  submit: "Upload this document",
  busy: "Uploading…",
  chooseFile: "Choose a file to upload.",
  tooLargePhoto: "This file is larger than {mb} MB. Take a photo of the page instead, or choose a smaller file.",
  tooLarge: "This file is larger than {mb} MB.",
  failed: "The file could not be uploaded. Please try again.",
  offline: "We could not reach our server. Check your internet connection and try again.",
  uploaded: "{kind} uploaded: {file}",
};

type Uploaded = { key: string; kindLabel: string; fileName: string };

/** The "uploaded" line with the kind in medium weight and the file name allowed to wrap anywhere. */
function UploadedText({ template, kind, file }: { template: string; kind: string; file: string }) {
  return (
    <span>
      {template.split(/(\{kind\}|\{file\})/).map((part, i) =>
        part === "{kind}" ? (
          <span key={i} className="font-medium">
            {kind}
          </span>
        ) : part === "{file}" ? (
          <span key={i} className="break-all">
            {file}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}

const SELECT =
  "h-12 w-full rounded-lg border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Upload documents ONE FILE AT A TIME (kind + file), so no request comes near the 4.5 MB body limit. Large photos are
 * shrunk in the browser first. Used by the candidate's signed upload page (`fields.token`) and by staff on the CV
 * submission page (`refreshOnUpload`), and in the worker's language by the People Portal travel page (`labels`).
 * The endpoint answers with ActionResult JSON.
 */
export function DocumentUploader({
  endpoint,
  kinds,
  fields = {},
  maxBytes,
  accept,
  typesLabel,
  refreshOnUpload = false,
  labels = DOCUMENT_UPLOADER_EN,
  scanner = null,
  className,
}: {
  endpoint: string;
  kinds: DocumentKindOption[];
  fields?: Record<string, string>;
  maxBytes: number;
  accept: string;
  typesLabel: string;
  refreshOnUpload?: boolean;
  labels?: DocumentUploaderLabels;
  /** The document scanner (scannerFor on the page); null or absent while switched off. */
  scanner?: ScannerConfig | null;
  className?: string;
}) {
  const router = useRouter();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState(kinds[0]?.value ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Uploaded[]>([]);
  const hint = kinds.find((k) => k.value === kind)?.hint;
  const maxMb = Math.floor(maxBytes / (1024 * 1024));

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!file) {
      setError(labels.chooseFile);
      fileInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const prepared = await shrinkImageIfNeeded(file, { maxBytes });
      if (prepared.size > maxBytes) {
        setError(formatLabel(labels.tooLargePhoto, { mb: maxMb }));
        return;
      }
      const data = new FormData();
      for (const [name, value] of Object.entries(fields)) data.set(name, value);
      data.set("kind", kind);
      data.set("file", prepared, prepared.name);
      const response = await fetch(endpoint, { method: "POST", body: data, headers: { Accept: "application/json" } });
      const result = (await response.json().catch(() => null)) as ActionResult<unknown> | null;
      if (!result || !result.ok) {
        if (response.status === 410 && labels.expired) setError(labels.expired);
        else setError(result && !result.ok ? result.error : response.status === 413 ? formatLabel(labels.tooLarge, { mb: maxMb }) : labels.failed);
        return;
      }
      setDone((list) => [...list, { key: `${Date.now()}-${list.length}`, kindLabel: kinds.find((k) => k.value === kind)?.label ?? kind, fileName: prepared.name }]);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      if (refreshOnUpload) router.refresh();
    } catch {
      setError(labels.offline);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      <form onSubmit={onSubmit} noValidate className="space-y-4" aria-describedby={error ? `${id}-error` : undefined}>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-kind`}>{labels.kind}</Label>
          <select id={`${id}-kind`} className={SELECT} value={kind} onChange={(e) => setKind(e.target.value)} disabled={busy}>
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
          {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-file`}>{labels.file}</Label>
          <input
            ref={fileInput}
            id={`${id}-file`}
            type="file"
            accept={accept}
            disabled={busy}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
            }}
            className="block w-full rounded-lg border border-input bg-white p-2 text-base file:mr-3 file:min-h-10 file:rounded-md file:border-0 file:bg-navy file:px-4 file:font-medium file:text-white"
          />
          <p className="text-sm text-muted-foreground">{formatLabel(labels.hint, { types: typesLabel, mb: maxMb })}</p>
          {scanner && acceptsPdf(accept) ? (
            <DocumentScan
              config={scanner}
              maxBytes={maxBytes}
              disabled={busy}
              current={file}
              onPdf={(f) => {
                setFile(f);
                setError(null);
                // The file input cannot hold a file made on the page; empty it so it does not show another name.
                if (fileInput.current) fileInput.current.value = "";
              }}
            />
          ) : null}
        </div>
        {error ? (
          <p id={`${id}-error`} role="alert" className="rounded-lg border border-destructive/40 bg-danger-soft p-3 text-sm text-danger-strong">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={busy} className="min-h-12 w-full text-base sm:w-auto">
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FileUp aria-hidden="true" />}
          {busy ? labels.busy : labels.submit}
        </Button>
      </form>
      <div aria-live="polite">
        {done.length ? (
          <ul className="space-y-2" data-testid="uploaded-documents">
            {done.map((d) => (
              <li key={d.key} className="flex items-start gap-2 rounded-lg border border-success/40 bg-success-soft p-3 text-sm text-foreground">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden="true" />
                <UploadedText template={labels.uploaded} kind={d.kindLabel} file={d.fileName} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
