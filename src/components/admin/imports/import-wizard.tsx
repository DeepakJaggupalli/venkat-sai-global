"use client";

import { CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ActionResult } from "@/lib/actions";
import { formatFileSize } from "@/lib/format";
import {
  IMPORT_ACCEPT,
  IMPORT_CHECK_PATH,
  IMPORT_ERRORS_PATH,
  IMPORT_RUN_PATH,
  importBatchHref,
  importTemplateHref,
  type DataImportKind,
  type ImportPreview,
  type ImportResult,
} from "@/modules/imports/fields";

import { ImportPreviewTable } from "./import-preview-table";

const BIG_BUTTON = "min-h-11 w-full px-5 sm:w-auto";
const n = (value: number) => value.toLocaleString("en-IN");
const rowsText = (value: number) => `${n(value)} ${value === 1 ? "row" : "rows"}`;

async function post<T>(url: string, body: FormData): Promise<ActionResult<T>> {
  try {
    const response = await fetch(url, { method: "POST", body, headers: { Accept: "application/json" } });
    const result = (await response.json().catch(() => null)) as ActionResult<T> | null;
    if (result) return result;
    return { ok: false, error: response.status === 413 ? "The file is larger than 4 MB. Split it into smaller files." : "Something went wrong. Please try again." };
  } catch {
    return { ok: false, error: "We could not send the file. If you changed it in Excel, choose it again. Otherwise check your internet connection and try again." };
  }
}

/**
 * The import steps on one page for one kind: template, choose file + check, preview (tabs Ready / Possible duplicates
 * / Problems, tick duplicates to add anyway, download the rows to fix), import, summary. The file stays in the browser
 * and is sent again for the import and the rows-to-fix download; the server never stores it.
 */
export function ImportWizard({ kind, kindLabel, hint, maxBytes, maxRows, firstColumn }: { kind: DataImportKind; kindLabel: string; hint: string; maxBytes: number; maxRows: number; firstColumn: string }) {
  const id = useId();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"check" | "import" | "errors" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [keep, setKeep] = useState<Set<number>>(() => new Set());
  const maxMb = Math.floor(maxBytes / (1024 * 1024));

  useEffect(() => {
    if (preview && !result) reviewHeading.current?.focus();
  }, [preview, result]);
  useEffect(() => {
    if (result) doneHeading.current?.focus();
  }, [result]);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setKeep(new Set());
    setError(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const formFor = (extra?: (body: FormData) => void): FormData | null => {
    if (!file) return null;
    const body = new FormData();
    body.set("file", file, file.name);
    body.set("kind", kind);
    extra?.(body);
    return body;
  };

  const check = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setPreview(null);
    setResult(null);
    setKeep(new Set());
    if (!file) {
      setError("Choose your Excel file first.");
      fileInput.current?.focus();
      return;
    }
    if (!/\.xlsx$/i.test(file.name)) {
      setError(/\.xls$/i.test(file.name) ? "This is an old Excel file (.xls). Open it in Excel, choose Save As, pick Excel Workbook (.xlsx), then choose the new file." : "Choose an Excel Workbook (.xlsx), for example our template.");
      return;
    }
    if (file.size > maxBytes) {
      setError(`The file is larger than ${maxMb} MB. Split it into smaller files of up to ${n(maxRows)} rows.`);
      return;
    }
    setBusy("check");
    const response = await post<ImportPreview>(IMPORT_CHECK_PATH, formFor()!);
    setBusy(null);
    if (!response.ok) setError(response.error);
    else if (response.data) setPreview(response.data);
  };

  const runImport = async () => {
    if (busy || !preview) return;
    const body = formFor((b) => {
      b.set("fileHash", preview.fileHash);
      for (const row of keep) b.append("keepRows", String(row));
    });
    if (!body) return;
    setBusy("import");
    setError(null);
    const response = await post<ImportResult>(IMPORT_RUN_PATH, body);
    setBusy(null);
    if (!response.ok) setError(response.error);
    else if (response.data) {
      setResult(response.data);
      router.refresh();
    }
  };

  const downloadProblems = async () => {
    const body = formFor();
    if (busy || !body) return;
    setBusy("errors");
    setError(null);
    try {
      const response = await fetch(IMPORT_ERRORS_PATH, { method: "POST", body });
      if (!response.ok) {
        const failed = (await response.json().catch(() => null)) as ActionResult<never> | null;
        setError(failed && !failed.ok ? failed.error : "The list could not be made. Please try again.");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${kind}-rows-to-fix.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("We could not send the file. Check your internet connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const errorBox = error ? (
    <p role="alert" className="rounded-lg border border-destructive/40 bg-danger-soft p-3 text-sm text-danger-strong">
      {error}
    </p>
  ) : null;

  if (result) {
    return (
      <SectionCard>
        <div className="space-y-4" data-testid="import-done">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-1 size-6 shrink-0 text-success-strong" aria-hidden="true" />
            <div>
              <h2 ref={doneHeading} tabIndex={-1} className="font-heading text-xl font-semibold text-foreground outline-none">
                {result.created ? `${rowsText(result.created)} added` : "Nothing was added"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                From {result.fileName}. {result.keptDuplicates ? `${rowsText(result.keptDuplicates)} marked as possible duplicates added because you ticked them. ` : ""}
                {result.skipped ? `${rowsText(result.skipped)} skipped: ${n(result.counts.problem)} need fixing, ${n(result.counts.duplicate - result.keptDuplicates)} possible duplicates not ticked.` : "No rows were skipped."}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">Nobody gets a message. Imported records are not marked as having agreed to be contacted.</p>
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild className={BIG_BUTTON}>
              <Link href={importBatchHref(result.batchId)}>See what was added</Link>
            </Button>
            <Button type="button" variant="outline" className={BIG_BUTTON} onClick={reset}>
              Import another file
            </Button>
          </div>
        </div>
      </SectionCard>
    );
  }

  const toAdd = preview ? preview.counts.ready + keep.size : 0;

  return (
    <div className="space-y-6">
      <SectionCard title="1. Download the template" description={`${hint} Up to ${n(maxRows)} rows per file.`}>
        <div className="space-y-3">
          <Button asChild variant="outline" className={BIG_BUTTON}>
            <a href={importTemplateHref(kind)} rel="nofollow" data-testid="import-template">
              <FileSpreadsheet aria-hidden="true" />
              Download {kindLabel.toLowerCase()} template
            </a>
          </Button>
          <p className="text-sm text-muted-foreground">Your own sheet works too if its first row has the same column names. The template&apos;s example row is never imported.</p>
        </div>
      </SectionCard>

      <SectionCard title="2. Choose your Excel file" description={`An Excel Workbook (.xlsx), up to ${maxMb} MB.`}>
        <form onSubmit={check} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-file`} className="text-sm font-medium text-foreground">
              Excel file of {kindLabel.toLowerCase()}
            </label>
            <input
              ref={fileInput}
              id={`${id}-file`}
              name="file"
              type="file"
              accept={IMPORT_ACCEPT}
              disabled={busy !== null}
              aria-invalid={error && !preview ? true : undefined}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setPreview(null);
                setKeep(new Set());
                setError(null);
              }}
              className="block w-full rounded-lg border border-input bg-white p-2 text-base file:mr-3 file:min-h-10 file:rounded-md file:border-0 file:bg-navy file:px-4 file:font-medium file:text-white"
            />
            {file ? (
              <p className="text-sm break-all text-muted-foreground">
                {file.name} · {formatFileSize(file.size)}
              </p>
            ) : null}
          </div>
          {!preview ? errorBox : null}
          <Button type="submit" aria-disabled={busy !== null || undefined} className={BIG_BUTTON} data-testid="import-check">
            {busy === "check" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
            {busy === "check" ? "Checking…" : "Check file"}
          </Button>
        </form>
      </SectionCard>

      {preview ? (
        <section aria-labelledby={`${id}-review`} className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5" data-testid="import-review">
          <div>
            <h2 id={`${id}-review`} ref={reviewHeading} tabIndex={-1} className="font-heading text-lg font-semibold text-foreground outline-none">
              3. Check and import
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {rowsText(preview.totalRows)} found in {preview.fileName} (sheet “{preview.sheetName}”, rows from {preview.headerRow + 1}).
            </p>
          </div>

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-success/40 bg-success-soft p-3">
              <dt className="text-sm text-success-strong">Ready</dt>
              <dd className="font-heading text-2xl font-semibold tabular-nums text-foreground">{n(preview.counts.ready)}</dd>
            </div>
            <div className="rounded-xl border border-warning/40 bg-warning-soft p-3">
              <dt className="text-sm text-warning-strong">Possible duplicates</dt>
              <dd className="font-heading text-2xl font-semibold tabular-nums text-foreground">{n(preview.counts.duplicate)}</dd>
            </div>
            <div className="rounded-xl border border-destructive/40 bg-danger-soft p-3">
              <dt className="text-sm text-danger-strong">Need fixing</dt>
              <dd className="font-heading text-2xl font-semibold tabular-nums text-foreground">{n(preview.counts.problem)}</dd>
            </div>
          </dl>

          <div className="space-y-1 text-sm">
            <p>
              <span className="font-medium text-foreground">Columns read:</span> <span className="text-muted-foreground">{preview.columnsUsed.join(", ")}</span>
            </p>
            {preview.columnsNotUsed.length ? (
              <p>
                <span className="font-medium text-foreground">Not used:</span> <span className="text-muted-foreground">{preview.columnsNotUsed.join(", ")}</span>
              </p>
            ) : null}
          </div>

          <Tabs defaultValue={preview.counts.problem ? "problem" : preview.counts.duplicate ? "duplicate" : "ready"}>
            <TabsList aria-label="Checked rows">
              <TabsTrigger value="ready">Ready ({n(preview.counts.ready)})</TabsTrigger>
              <TabsTrigger value="duplicate">Possible duplicates ({n(preview.counts.duplicate)})</TabsTrigger>
              <TabsTrigger value="problem">Problems ({n(preview.counts.problem)})</TabsTrigger>
            </TabsList>
            <TabsContent value="ready" className="pt-3">
              <ImportPreviewTable caption="Rows ready to add" rows={preview.rows.ready} total={preview.counts.ready} firstColumn={firstColumn} />
            </TabsContent>
            <TabsContent value="duplicate" className="space-y-3 pt-3">
              <p className="text-sm text-muted-foreground">These may already be in the system, or repeat a row higher up in the file. They are skipped unless you tick Add anyway.</p>
              <ImportPreviewTable
                caption="Possible duplicates"
                rows={preview.rows.duplicate}
                total={preview.counts.duplicate}
                firstColumn={firstColumn}
                keep={keep}
                disabled={busy !== null}
                onKeepChange={(row, checked) =>
                  setKeep((current) => {
                    const next = new Set(current);
                    if (checked) next.add(row);
                    else next.delete(row);
                    return next;
                  })
                }
              />
            </TabsContent>
            <TabsContent value="problem" className="space-y-3 pt-3">
              <p className="text-sm text-muted-foreground">These rows are skipped. Download them, fix them in Excel and import that file: rows already added show as possible duplicates next time.</p>
              {preview.counts.problem ? (
                <Button type="button" variant="outline" onClick={downloadProblems} aria-disabled={busy !== null || undefined} data-testid="import-errors">
                  {busy === "errors" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
                  Download rows to fix
                </Button>
              ) : null}
              <ImportPreviewTable caption="Rows that need fixing" rows={preview.rows.problem} total={preview.counts.problem} firstColumn={firstColumn} />
            </TabsContent>
          </Tabs>

          <div className="space-y-3 border-t border-border pt-4">
            {toAdd ? (
              <p className="text-sm text-foreground">
                {rowsText(toAdd)} will be added{keep.size ? `, including ${rowsText(keep.size)} ticked as possible duplicates` : ""}. Nobody gets a message.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing to import from this file yet. Fix the rows in Excel, or tick possible duplicates to add them anyway.</p>
            )}
            {errorBox}
            <div className="flex flex-col gap-3 sm:flex-row">
              {toAdd ? (
                <Button type="button" onClick={runImport} aria-disabled={busy !== null || undefined} className={BIG_BUTTON} data-testid="import-run">
                  {busy === "import" ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                  {busy === "import" ? "Importing…" : `Import ${rowsText(toAdd)}`}
                </Button>
              ) : null}
              <Button type="button" variant="outline" className={BIG_BUTTON} onClick={reset} disabled={busy !== null}>
                Choose a different file
              </Button>
            </div>
          </div>
          <p aria-live="polite" className="sr-only">
            {busy === "import" ? "Importing" : busy === "errors" ? "Making the list of rows to fix" : ""}
          </p>
        </section>
      ) : null}
    </div>
  );
}
