import { makePdf } from '../../test/make-pdf.js';
import { NoTextLayerError, PdfTextExtractor } from './pdf-text-extractor.js';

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
