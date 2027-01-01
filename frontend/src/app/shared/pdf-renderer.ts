import { Injectable, InjectionToken } from '@angular/core';

// Whether an <iframe> can show a PDF with the browser's own viewer. Phones and tablets cannot be
// trusted with it: Chrome on Android shows nothing, and Safari on iOS shows only the first page.
export const EMBEDS_PDF = new InjectionToken<boolean>('EMBEDS_PDF', {
  providedIn: 'root',
  factory: () => navigator.pdfViewerEnabled && !matchMedia('(pointer: coarse)').matches,
});

// Canvas width in pixels: sharp on a phone also when zoomed in, and below the size limit of iOS.
const RENDER_WIDTH = 2000;

export interface PageRendering {
  done: Promise<void>; // rejects when the page cannot be drawn, or after cancel()
  cancel(): void;
}

export interface OpenedPdf {
  pageCount: number;
  render(pageNumber: number, canvas: HTMLCanvasElement): PageRendering;
  close(): void;
}

// Draws PDF pages with pdf.js, for browsers that cannot show a PDF inside a page.
// pdf.js is large, so it is only downloaded when the first PDF is opened this way.
@Injectable({ providedIn: 'root' })
export class PdfRenderer {
  async open(url: string): Promise<OpenedPdf> {
    // The "legacy" build also runs on phones with an older browser.
    const { GlobalWorkerOptions, getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    GlobalWorkerOptions.workerPort ??= new Worker(new URL('./pdf.worker', import.meta.url), {
      type: 'module',
    });

    const data = await (await fetch(url)).arrayBuffer();
    const loading = getDocument({ data });
    const pdf = await loading.promise;

    return {
      pageCount: pdf.numPages,
      render: (pageNumber, canvas) => {
        let cancelled = false;
        let cancelDrawing: (() => void) | undefined;
        const draw = async () => {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) {
            return;
          }
          const scale = RENDER_WIDTH / page.getViewport({ scale: 1 }).width;
          const viewport = page.getViewport({ scale });
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const task = page.render({ canvas, viewport });
          cancelDrawing = () => task.cancel();
          await task.promise;
        };
        return {
          done: draw(),
          cancel: () => {
            cancelled = true;
            cancelDrawing?.();
          },
        };
      },
      close: () => void loading.destroy(),
    };
  }
}
