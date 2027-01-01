import { type Signal, effect, signal } from '@angular/core';
import type { SafeResourceUrl, DomSanitizer } from '@angular/platform-browser';

// A blob: URL for a file in browser memory, null while there is none.
// The URL keeps the file in memory until it is revoked. onCleanup runs when a new file arrives
// and when the component is destroyed, so no URL outlives its page.
// Call it in a constructor or field initializer: effect() needs the injection context.
export function objectUrl(file: () => Blob | undefined): Signal<string | null> {
  const url = signal<string | null>(null);
  effect((onCleanup) => {
    const blob = file();
    if (!blob) {
      url.set(null);
      return;
    }
    const created = URL.createObjectURL(blob);
    url.set(created);
    onCleanup(() => URL.revokeObjectURL(created));
  });
  return url.asReadonly();
}

// The address for an <iframe> that shows the PDF at a page in the browser's built-in viewer.
// page can carry more viewer options: "4&zoom=50".
// Angular blocks unknown iframe sources. Only pass a URL from objectUrl(): it is safe because we
// created it from our own API response, not from user input.
export function pdfPageUrl(
  sanitizer: DomSanitizer,
  blobUrl: string,
  page: string | null,
): SafeResourceUrl {
  return sanitizer.bypassSecurityTrustResourceUrl(page ? `${blobUrl}#page=${page}` : blobUrl);
}
