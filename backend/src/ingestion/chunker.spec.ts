import { chunkPages } from './chunker.js';

// Small sizes keep the test data readable.
const options = { maxChars: 40, overlapChars: 15 };

describe('chunkPages', () => {
  it('keeps a short page in one chunk and numbers chunks across the document', () => {
    const chunks = chunkPages(
      [
        { pageNumber: 1, text: 'Executive summary' },
        { pageNumber: 2, text: '' },
        { pageNumber: 3, text: 'Total assets 46,666,664' },
      ],
      options,
    );

    expect(chunks).toEqual([
      { pageNumber: 1, chunkIndex: 0, content: 'Executive summary' },
      { pageNumber: 3, chunkIndex: 1, content: 'Total assets 46,666,664' },
    ]);
  });

  it('splits a long page between lines, within the size limit', () => {
    const lines = [
      'Net interest income 1,068,678',
      'Net fees 290,263',
      'Operating expenses -634,393',
      'Total risk costs -83,666',
      'Corporate taxes -311,385',
    ];
    const chunks = chunkPages(
      [{ pageNumber: 7, text: lines.join('\n') }],
      options,
    );

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.pageNumber).toBe(7);
      expect(chunk.content.length).toBeLessThanOrEqual(options.maxChars);
      // Every line of a chunk is a whole line of the page: table rows are never cut.
      for (const line of chunk.content.split('\n')) {
        expect(lines).toContain(line);
      }
    }
    // Together the chunks cover every line.
    const covered = new Set(
      chunks.flatMap((chunk) => chunk.content.split('\n')),
    );
    expect([...covered].sort()).toEqual([...lines].sort());
  });

  it('repeats the last short line of a chunk at the start of the next one', () => {
    const chunks = chunkPages(
      [
        {
          pageNumber: 1,
          text: 'First line of the page here\nROE 17.5%\nSecond long line of the page',
        },
      ],
      options,
    );

    expect(chunks.map((chunk) => chunk.content)).toEqual([
      'First line of the page here\nROE 17.5%',
      'ROE 17.5%\nSecond long line of the page',
    ]);
  });

  it('never puts text of two pages into one chunk', () => {
    const chunks = chunkPages(
      [
        { pageNumber: 1, text: 'end of page one' },
        { pageNumber: 2, text: 'start of page two' },
      ],
      options,
    );

    expect(chunks).toHaveLength(2);
    expect(chunks[0].content).toBe('end of page one');
    expect(chunks[1]).toMatchObject({
      pageNumber: 2,
      content: 'start of page two',
    });
  });

  it('cuts a line longer than a chunk between words', () => {
    const line =
      'OTP Group continued its strong financial performance in the first half of 2026';
    const chunks = chunkPages([{ pageNumber: 1, text: line }], options);

    expect(chunks.length).toBeGreaterThan(1);
    expect(
      chunks.every((chunk) => chunk.content.length <= options.maxChars),
    ).toBe(true);
    expect(chunks.map((chunk) => chunk.content).join(' ')).toBe(line);
  });
});
