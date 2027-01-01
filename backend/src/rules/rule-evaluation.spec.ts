import type { MetricKey } from '../metrics/metric-definitions.js';
import type { MetricSeries } from '../metrics/metric-series.js';
import { findCurrentValue, isMet } from './rule-evaluation.js';

// { '2026Q1': 15.9 } → a quarterly series, oldest first.
function series(
  key: MetricKey,
  values: Record<string, number | null>,
): MetricSeries {
  return {
    key,
    names: { hu: key, en: key },
    unit: '%',
    points: Object.entries(values).map(([period, value]) => {
      const [periodYear, periodQuarter] = period.split('Q').map(Number);
      return {
        id: period,
        periodYear,
        periodQuarter,
        value,
        manuallyEdited: false,
        documentId: `report-${period}`,
        documentTitle: `Report ${period}`,
        sourcePage: value === null ? null : 2,
        sourceSnippet: null,
      };
    }),
  };
}

const SHARE_DATA = [
  series('CLOSING_PRICE', { '2025Q4': 36000, '2026Q1': 35420 }),
  series('BOOK_VALUE_PER_SHARE', { '2025Q4': 22000, '2026Q1': 22930 }),
  series('EPS', {
    '2025Q2': 1279,
    '2025Q3': 1286,
    '2025Q4': 1166,
    '2026Q1': 697,
  }),
];

describe('isMet', () => {
  it('compares strictly, so a value equal to the threshold does not meet the rule', () => {
    expect(isMet('BELOW', 1.49, 1.5)).toBe(true);
    expect(isMet('BELOW', 1.5, 1.5)).toBe(false);
    expect(isMet('ABOVE', 1.51, 1.5)).toBe(true);
    expect(isMet('ABOVE', 1.5, 1.5)).toBe(false);
  });
});

describe('findCurrentValue', () => {
  it('returns the newest quarter of a metric with its source', () => {
    const cet1 = series('CET1', { '2025Q4': 18.1, '2026Q1': 17.6 });

    expect(findCurrentValue('CET1', [cet1])).toEqual({
      value: 17.6,
      periodYear: 2026,
      periodQuarter: 1,
      price: null,
      documentId: 'report-2026Q1',
      sourcePage: 2,
    });
  });

  it('skips a quarter where the metric was not found', () => {
    const cet1 = series('CET1', { '2025Q4': 18.1, '2026Q1': null });

    expect(findCurrentValue('CET1', [cet1])).toMatchObject({
      value: 18.1,
      periodYear: 2025,
      periodQuarter: 4,
    });
  });

  it('returns null when there is no figure', () => {
    expect(findCurrentValue('CET1', [series('CET1', {})])).toBeNull();
    expect(findCurrentValue('PRICE_TO_BOOK', [], 45000)).toBeNull();
  });

  it('uses the closing price of the newest quarter when the user gives no price', () => {
    expect(findCurrentValue('PRICE_TO_BOOK', SHARE_DATA)).toEqual({
      value: 1.54,
      periodYear: 2026,
      periodQuarter: 1,
      price: 35420,
      documentId: 'report-2026Q1',
      sourcePage: 2,
    });
  });

  it("uses the user's price for both ratios", () => {
    expect(findCurrentValue('PRICE_TO_BOOK', SHARE_DATA, 45860)).toMatchObject({
      value: 2,
      price: 45860,
    });
    // 44 280 / (1279 + 1286 + 1166 + 697)
    expect(
      findCurrentValue('PRICE_TO_EARNINGS', SHARE_DATA, 44280),
    ).toMatchObject({ value: 10, price: 44280, documentId: null });
  });

  it('gives no P/E after four quarters with a loss, instead of an older one', () => {
    const shareData = [
      series('CLOSING_PRICE', { '2025Q4': 36000, '2026Q1': 30000 }),
      series('EPS', {
        '2025Q1': 1000,
        '2025Q2': 1000,
        '2025Q3': 1000,
        '2025Q4': 1000,
        '2026Q1': -9000,
      }),
    ];

    expect(findCurrentValue('PRICE_TO_EARNINGS', shareData)).toBeNull();
  });
});
