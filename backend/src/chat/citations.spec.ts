import { extractCitations, SNIPPET_LENGTH } from './citations.js';
import { KEY_METRICS_HEADING } from './key-metrics.service.js';
import type { RetrievedChunk } from './retrieval.service.js';

function chunk(n: number, content = `Content of chunk ${n}`): RetrievedChunk {
  return {
    id: `chunk-${n}`,
    content,
    pageNumber: n * 10,
    documentId: `doc-${n}`,
    title: `Report ${n}`,
    periodYear: 2026,
    periodQuarter: 1,
  };
}

const chunks = [chunk(1), chunk(2), chunk(3), chunk(4)];

describe('extractCitations', () => {
  it('returns only the cited chunks, in the order they are first cited', () => {
    const citations = extractCitations(
      'Profit grew [3]. The margin was 4.1% [1]. Profit was HUF 1 bn [3].',
      chunks,
    );

    expect(citations).toEqual([
      {
        marker: 3,
        documentId: 'doc-3',
        title: 'Report 3',
        periodYear: 2026,
        periodQuarter: 1,
        pageNumber: 30,
        snippet: 'Content of chunk 3',
      },
      expect.objectContaining({
        marker: 1,
        documentId: 'doc-1',
        pageNumber: 10,
      }),
    ]);
  });

  it('reads adjacent and comma-separated markers', () => {
    const citations = extractCitations('A [2][4]. B [1, 3].', chunks);

    expect(citations.map((c) => c.marker)).toEqual([2, 4, 1, 3]);
  });

  it('returns no citations for an answer without markers', () => {
    expect(
      extractCitations(
        'The uploaded documents do not contain this information.',
        chunks,
      ),
    ).toEqual([]);
  });

  it('ignores numbers that do not belong to a source', () => {
    const citations = extractCitations(
      'See [0], [5] and [2026]. Margin [2].',
      chunks,
    );

    expect(citations.map((c) => c.marker)).toEqual([2]);
  });

  it('shortens long chunk text to a one-line snippet', () => {
    const long = chunk(1, `Net interest\nmargin   ${'x'.repeat(300)}`);

    const [citation] = extractCitations('[1]', [long]);

    expect(citation.snippet.startsWith('Net interest margin x')).toBe(true);
    expect(citation.snippet.endsWith('…')).toBe(true);
    expect(citation.snippet.length).toBe(SNIPPET_LENGTH + 1);
  });

  it('has no quote for the extracted metrics', () => {
    const metrics = chunk(1, `${KEY_METRICS_HEADING}:\nROE: 21.5 %`);

    expect(extractCitations('[1]', [metrics])[0].snippet).toBe('');
  });
});
