import type { RuleCondition } from '../generated/prisma/enums.js';
import type { MetricSeries } from '../metrics/metric-series.js';
import {
  buildValuation,
  ratio,
  type ValuationPoint,
} from '../metrics/valuation.js';
import type { RatioSubject, RuleSubject } from './rule-subjects.js';

// The newest figure a rule is compared with, and where it comes from.
export interface CurrentValue {
  value: number;
  // The quarter of the report figure: the metric itself, or what the price is divided by.
  periodYear: number;
  periodQuarter: number;
  price: number | null; // the share price used; only for P/B and P/E
  // The report page of the figure. null for P/E: its earnings come from four reports.
  documentId: string | null;
  sourcePage: number | null;
}

// Strictly below or above: a value equal to the threshold does not meet the rule.
export function isMet(
  condition: RuleCondition,
  value: number,
  threshold: number,
): boolean {
  return condition === 'BELOW' ? value < threshold : value > threshold;
}

// Takes the quarterly series of all metrics. Without a price from the user, the ratios use
// the closing price of the newest quarter. null when there is no figure to compare with.
export function findCurrentValue(
  subject: RuleSubject,
  series: MetricSeries[],
  userPrice?: number,
): CurrentValue | null {
  if (subject === 'PRICE_TO_BOOK' || subject === 'PRICE_TO_EARNINGS') {
    return currentRatio(subject, buildValuation(series), userPrice);
  }
  // A quarter where the metric was not found is skipped; the answer names the quarter it does use.
  const point = series
    .find((s) => s.key === subject)
    ?.points.findLast((p) => p.value !== null);
  if (!point || point.value === null || point.periodQuarter === null) {
    return null;
  }
  return {
    value: point.value,
    periodYear: point.periodYear,
    periodQuarter: point.periodQuarter,
    price: null,
    documentId: point.documentId,
    sourcePage: point.sourcePage,
  };
}

function currentRatio(
  subject: RatioSubject,
  points: ValuationPoint[],
  userPrice?: number,
): CurrentValue | null {
  const divisorOf = (point: ValuationPoint) =>
    subject === 'PRICE_TO_BOOK'
      ? (point.bookValuePerShare?.value ?? null)
      : point.epsLastFourQuarters;

  const newest = points.findLast((point) => divisorOf(point) !== null);
  if (!newest) {
    return null;
  }
  const price = userPrice ?? newest.closingPrice?.value ?? null;
  // null also when the newest four quarters ended in a loss: an older P/E would be misleading.
  const value = ratio(price, divisorOf(newest));
  if (value === null) {
    return null;
  }
  const source = subject === 'PRICE_TO_BOOK' ? newest.bookValuePerShare : null;
  return {
    value,
    periodYear: newest.periodYear,
    periodQuarter: newest.periodQuarter,
    price,
    documentId: source?.documentId ?? null,
    sourcePage: source?.sourcePage ?? null,
  };
}
