import { vi } from 'vitest';
import type { OpenedPdf, PdfRenderer } from './pdf-renderer';

// For tests: jsdom has no canvas and no workers, so pdf.js cannot run there.
export function fakePdfRenderer(pageCount: number, pdf: Partial<OpenedPdf> = {}) {
  return {
    open: () =>
      Promise.resolve({
        pageCount,
        render: () => ({ done: Promise.resolve(), cancel: vi.fn() }),
        close: vi.fn(),
        ...pdf,
      }),
  } satisfies PdfRenderer;
}
