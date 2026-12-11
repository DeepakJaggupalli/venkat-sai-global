/**
 * Copies `text` to the clipboard (client-only). Falls back to selecting the read-only `fallback` field and
 * execCommand("copy") on insecure contexts or when permission is denied. Used by the public /refer link card and the
 * worker "Refer a friend" link box.
 */
export async function copyText(text: string, fallback: HTMLInputElement | null): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Insecure context or permission denied: fall back to selecting the field.
  }
  if (!fallback) return false;
  fallback.focus();
  fallback.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  }
}
