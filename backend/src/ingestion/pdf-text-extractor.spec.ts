import { NoTextLayerError, PdfTextExtractor } from './pdf-text-extractor.js';

// Builds a minimal valid PDF with one page per entry. Each page shows its lines of text,
// or nothing at all for an empty array (like a scanned page without a text layer).
function makePdf(pages: string[][]): Buffer {
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((lines, i) => {
    const pageId = pageIds[i];
    const stream = lines.length
      ? `BT /F1 12 Tf 14 TL 72 720 Td ${lines.map((line) => `(${line}) Tj T*`).join(' ')} ET`
      : '';
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

describe('PdfTextExtractor', () => {
  const extractor = new PdfTextExtractor();

  it('returns the text of each page with its 1-based page number', async () => {
    const pages = await extractor.extractPages(
      makePdf([
        [
          'Consolidated profit after tax 482,738',
          'Net interest income 1,068,678',
        ],
        ['Total assets 46,666,664'],
      ]),
    );

    expect(pages).toHaveLength(2);
    expect(pages[0].pageNumber).toBe(1);
    expect(pages[0].text).toContain('Consolidated profit after tax 482,738');
    expect(pages[0].text).toContain('Net interest income 1,068,678');
    expect(pages[1]).toEqual({
      pageNumber: 2,
      text: 'Total assets 46,666,664',
    });
  });

  it('keeps an empty page so the page numbers stay correct', async () => {
    const pages = await extractor.extractPages(
      makePdf([
        ['Executive summary of the first half of 2026 results'],
        [],
        ['Page three text'],
      ]),
    );

    expect(pages.map((page) => page.pageNumber)).toEqual([1, 2, 3]);
    expect(pages[1].text).toBe('');
    expect(pages[2].text).toBe('Page three text');
  });

  it('rejects a PDF without a text layer', async () => {
    await expect(
      extractor.extractPages(makePdf([[], [], ['12']])),
    ).rejects.toThrow(NoTextLayerError);
  });

  it('rejects a file that cannot be parsed as a PDF', async () => {
    await expect(
      extractor.extractPages(Buffer.from('%PDF-1.7 broken')),
    ).rejects.toThrow();
  });
});
