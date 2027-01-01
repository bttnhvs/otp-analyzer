import type { MetricKey } from './metric-definitions.js';
import type { MetricPoint, MetricSeries } from './metric-series.js';

// The metrics the valuation ratios are calculated from.
export const VALUATION_KEYS = [
  'CLOSING_PRICE',
  'BOOK_VALUE_PER_SHARE',
  'EPS',
] as const satisfies readonly MetricKey[];

// The valuation at the end of one quarter. The ratios are calculated here, not read from the report;
// the inputs keep their source page, so a user can check them.
export interface ValuationPoint {
  periodYear: number;
  periodQuarter: number;
  closingPrice: MetricPoint | null;
  bookValuePerShare: MetricPoint | null;
  // Earnings of this quarter and the three before it. null when one of the four is missing.
  epsLastFourQuarters: number | null;
  priceToBook: number | null; // P/B
  priceToEarnings: number | null; // P/E
}

// One point per quarter, oldest first. Takes the quarterly series of VALUATION_KEYS.
export function buildValuation(series: MetricSeries[]): ValuationPoint[] {
  const prices = byQuarter(series, 'CLOSING_PRICE');
  const bookValues = byQuarter(series, 'BOOK_VALUE_PER_SHARE');
  const earnings = byQuarter(series, 'EPS');

  const quarters = new Set([
    ...prices.keys(),
    ...bookValues.keys(),
    ...earnings.keys(),
  ]);
  return [...quarters]
    .sort((a, b) => a - b)
    .map((quarter) => {
      const closingPrice = prices.get(quarter) ?? null;
      const bookValuePerShare = bookValues.get(quarter) ?? null;
      const price = closingPrice?.value ?? null;
      const eps = sumOfLastFour(earnings, quarter);
      return {
        periodYear: Math.floor(quarter / 4),
        periodQuarter: (quarter % 4) + 1,
        closingPrice,
        bookValuePerShare,
        epsLastFourQuarters: eps,
        priceToBook: ratio(price, bookValuePerShare?.value ?? null),
        priceToEarnings: ratio(price, eps),
      };
    });
}

// The points of one metric by quarter number. Consecutive quarters get consecutive numbers,
// also across a year end, so "the quarter before" is always number - 1.
function byQuarter(
  series: MetricSeries[],
  key: MetricKey,
): Map<number, MetricPoint> {
  const points = series.find((s) => s.key === key)?.points ?? [];
  return new Map(
    points.map((p) => [p.periodYear * 4 + (p.periodQuarter ?? 1) - 1, p]),
  );
}

// One quarter's earnings would swing with the season, so P/E uses a full year. A missing quarter
// gives null: a sum of three would look like a too expensive share.
function sumOfLastFour(
  earnings: Map<number, MetricPoint>,
  quarter: number,
): number | null {
  let sum = 0;
  for (let q = quarter - 3; q <= quarter; q++) {
    const value = earnings.get(q)?.value ?? null;
    if (value === null) {
      return null;
    }
    sum += value;
  }
  return sum;
}

// Rounded to two decimals. null without a positive divisor: a P/E of a loss-making year has no meaning.
export function ratio(
  price: number | null,
  perShare: number | null,
): number | null {
  if (price === null || perShare === null || perShare <= 0) {
    return null;
  }
  return Math.round((price / perShare) * 100) / 100;
}
