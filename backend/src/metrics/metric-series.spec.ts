import { buildSeries, type StoredMetric } from './metric-series.js';

let nextId = 1;

// A stored ROE value of a Q1 2026 quarterly report, with the given changes.
function row(
  changes: Partial<Omit<StoredMetric, 'document'>> = {},
  document: Partial<StoredMetric['document']> = {},
): StoredMetric {
  const id = String(nextId++);
  return {
    id: `m${id}`,
    key: 'ROE',
    value: 18,
    sourcePage: 3,
    sourceSnippet: 'ROE (adjusted) 18%',
    manuallyEdited: false,
    ...changes,
    document: {
      id: `d${id}`,
      title: 'Q1 2026 report',
      type: 'QUARTERLY_REPORT',
      periodYear: 2026,
      periodQuarter: 1,
      createdAt: new Date('2026-05-01'),
      ...document,
    },
  };
}

function pointIds(
  rows: StoredMetric[],
  granularity: 'quarter' | 'year' = 'quarter',
) {
  return buildSeries(rows, ['ROE'], granularity)[0].points.map((p) => p.id);
}

describe('buildSeries', () => {
  it('returns one series per requested key in definition order, empty ones included', () => {
    const series = buildSeries([row()], ['NIM', 'ROE'], 'quarter');

    expect(series.map((s) => s.key)).toEqual(['ROE', 'NIM']);
    expect(series[0]).toMatchObject({
      unit: '%',
      betterWhen: 'higher',
      names: { en: 'Return on equity (ROE)' },
    });
    expect(series[1].points).toEqual([]);
  });

  it('returns a point with its evidence, oldest period first', () => {
    const q2 = row({ value: 17.5 }, { periodQuarter: 2 });
    const q4 = row({ value: 19 }, { periodYear: 2025, periodQuarter: 4 });

    const points = buildSeries([q2, q4], ['ROE'], 'quarter')[0].points;

    expect(points.map((p) => [p.periodYear, p.periodQuarter])).toEqual([
      [2025, 4],
      [2026, 2],
    ]);
    expect(points[0]).toEqual({
      id: q4.id,
      periodYear: 2025,
      periodQuarter: 4,
      value: 19,
      manuallyEdited: false,
      documentId: q4.document.id,
      documentTitle: 'Q1 2026 report',
      sourcePage: 3,
      sourceSnippet: 'ROE (adjusted) 18%',
    });
  });

  it('keeps a value that was not found, so the chart can show the gap', () => {
    const notFound = row({
      value: null,
      sourcePage: null,
      sourceSnippet: null,
    });

    expect(
      buildSeries([notFound], ['ROE'], 'quarter')[0].points[0].value,
    ).toBeNull();
  });

  describe('when several documents cover the same period', () => {
    it('prefers a manually edited value', () => {
      const edited = row(
        { manuallyEdited: true },
        { createdAt: new Date('2026-01-01') },
      );

      expect(pointIds([row(), edited])).toEqual([edited.id]);
    });

    it('prefers the matching report type over a newer presentation', () => {
      const report = row();
      const presentation = row(
        {},
        { type: 'INVESTOR_PRESENTATION', createdAt: new Date('2026-06-01') },
      );

      expect(pointIds([presentation, report])).toEqual([report.id]);
    });

    it('prefers an annual report for full-year values', () => {
      const annual = row({}, { type: 'ANNUAL_REPORT', periodQuarter: null });
      const presentation = row(
        {},
        {
          type: 'INVESTOR_PRESENTATION',
          periodQuarter: null,
          createdAt: new Date('2026-06-01'),
        },
      );

      expect(pointIds([presentation, annual], 'year')).toEqual([annual.id]);
    });

    it('prefers a found value over a newer "not found"', () => {
      const presentation = row({}, { type: 'INVESTOR_PRESENTATION' });
      const notFound = row(
        { value: null },
        { createdAt: new Date('2026-06-01') },
      );

      expect(pointIds([notFound, presentation])).toEqual([presentation.id]);
    });

    it('otherwise takes the most recently created document', () => {
      const hungarian = row({}, { createdAt: new Date('2026-05-01') });
      const english = row({}, { createdAt: new Date('2026-05-02') });

      expect(pointIds([english, hungarian])).toEqual([english.id]);
    });
  });
});
