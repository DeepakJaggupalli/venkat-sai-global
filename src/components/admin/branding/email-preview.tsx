/**
 * The sample notification email in a sandboxed frame (no scripts, no same-origin access), as the template editor
 * shows its previews, with the plain-text part underneath for clients that do not show HTML.
 */
export function EmailPreview({ html, text }: { html: string; text: string }) {
  return (
    <div className="space-y-4">
      <iframe title="Sample notification email" sandbox="" srcDoc={html} className="h-[36rem] w-full rounded-xl border border-border bg-white" />
      <details className="rounded-xl border border-border p-4">
        <summary className="cursor-pointer text-sm font-medium">Plain-text version</summary>
        <pre className="mt-3 text-xs leading-5 break-words whitespace-pre-wrap text-muted-foreground">{text}</pre>
      </details>
    </div>
  );
}
