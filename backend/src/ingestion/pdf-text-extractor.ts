import { Injectable } from '@nestjs/common';
// The "legacy" build is the one pdfjs recommends for Node.js.
import { VerbosityLevel, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface PageText {
  pageNumber: number; // 1-based, as shown in a PDF viewer
  text: string;
}

// Thrown when a PDF has (almost) no text, e.g. a scanned document without OCR.
// A plain Error, not an HTTP exception: extraction runs in the background, not in a request.
export class NoTextLayerError extends Error {
  constructor() {
    super('no extractable text');
    this.name = 'NoTextLayerError';
  }
}

// Below this many non-whitespace characters in the whole document we treat it as having no text layer.
// A scanned report can still contain a few characters (e.g. a page number added by the scanner).
const MIN_TEXT_CHARS = 50;

// Extracts the text of a PDF page by page. Approach chosen in the M3 spike, see ARCHITECTURE.md 5.1:
// text items in content order, a newline wherever pdfjs marks the end of a line.
@Injectable()
export class PdfTextExtractor {
  async extractPages(file: Buffer): Promise<PageText[]> {
    // pdfjs takes over the bytes it is given, so pass a copy instead of the caller's buffer.
    const loadingTask = getDocument({
      data: new Uint8Array(file),
      verbosity: VerbosityLevel.ERRORS, // hide font warnings that do not affect the text
    });

    try {
      const pdf = await loadingTask.promise;
      const pages: PageText[] = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) =>
            'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '',
          )
          .join('');
        pages.push({ pageNumber, text: normalize(text) });
        page.cleanup();
      }

      const textChars = pages.reduce(
        (sum, page) => sum + page.text.replace(/\s/g, '').length,
        0,
      );
      if (textChars < MIN_TEXT_CHARS) {
        throw new NoTextLayerError();
      }
      return pages;
    } finally {
      // Frees the parsed document; without this every processed PDF would stay in memory.
      await loadingTask.destroy();
    }
  }
}

// Trims trailing spaces on each line and squeezes runs of blank lines.
function normalize(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
