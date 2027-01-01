import type { MetricKey } from './metric-definitions.js';
import type { MetricPoint, MetricSeries } from './metric-series.js';
import { buildValuation } from './valuation.js';

// "2025Q2" → a point of that quarter.
function point(period: string, value: number | null): MetricPoint {
  const [year, quarter] = period.split('Q').map(Number);
  return {
    id: period,
    periodYear: year,
    periodQuarter: quarter,
    value,
    manuallyEdited: false,
    documentId: `report-${period}`,
    documentTitle: `Report ${period}`,
    sourcePage: value === null ? null : 2,
    sourceSnippet: null,
  };
}

function series(
  key: MetricKey,
  values: Record<string, number | null>,
): MetricSeries {
  return {
    key,
    names: { hu: key, en: key },
    unit: 'HUF',
    points: Object.entries(values).map(([period, value]) =>
      point(period, value),
    ),
  };
}

// The figures of OTP's reports.
const EPS = {
  '2025Q2': 1279,
  '2025Q3': 1286,
  '2025Q4': 1166,
  '2026Q1': 697,
};

describe('buildValuation', () => {
  it('divides the price by the book value and by the earnings of the last four quarters', () => {
    const points = buildValuation([
      series('CLOSING_PRICE', { '2026Q1': 35420 }),
      series('BOOK_VALUE_PER_SHARE', { '2026Q1': 22930 }),
      series('EPS', EPS),
    ]);

    expect(points.at(-1)).toMatchObject({
      periodYear: 2026,
      periodQuarter: 1,
      // The inputs keep their source.
      closingPrice: { value: 35420, documentId: 'report-2026Q1' },
      bookValuePerShare: { value: 22930, sourcePage: 2 },
      epsLastFourQuarters: 4428,
      priceToBook: 1.54,
      priceToEarnings: 8,
    });
  });

  it('has no P/E when one of the four quarters is missing, but still a P/B', () => {
    const price = series('CLOSING_PRICE', { '2026Q1': 35420 });
    const book = series('BOOK_VALUE_PER_SHARE', { '2026Q1': 22930 });
    const { '2025Q3': _, ...withoutReport } = EPS;

    for (const eps of [withoutReport, { ...EPS, '2025Q3': null }]) {
      const last = buildValuation([price, book, series('EPS', eps)]).at(-1);
      expect(last).toMatchObject({
        epsLastFourQuarters: null,
        priceToEarnings: null,
        priceToBook: 1.54,
      });
    }
  });

  it('has no ratios without a price or a book value', () => {
    const points = buildValuation([
      series('CLOSING_PRICE', { '2025Q4': 35100, '2026Q1': null }),
      series('BOOK_VALUE_PER_SHARE', { '2026Q1': 22930 }),
      series('EPS', EPS),
    ]);

    expect(points.map((p) => p.priceToBook)).toEqual([null, null, null, null]);
    expect(points.at(-1)?.priceToEarnings).toBeNull();
  });

  it('has no P/E for a year with a loss', () => {
    const points = buildValuation([
      series('CLOSING_PRICE', { '2026Q1': 35420 }),
      series('EPS', { ...EPS, '2025Q4': -5000 }),
    ]);

    expect(points.at(-1)).toMatchObject({
      epsLastFourQuarters: -1738,
      priceToEarnings: null,
    });
  });

  it('is oldest first, and empty without data', () => {
    const points = buildValuation([
      series('CLOSING_PRICE', { '2026Q1': 35420 }),
      series('BOOK_VALUE_PER_SHARE', { '2025Q4': 22074 }),
    ]);

    expect(points.map((p) => [p.periodYear, p.periodQuarter])).toEqual([
      [2025, 4],
      [2026, 1],
    ]);
    expect(buildValuation([])).toEqual([]);
  });
});
