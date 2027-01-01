import type { MetricPointDto, MetricSeriesDto, MetricUnit } from '../../core/api/metrics';
import { formatPeriod } from '../documents/document-labels';
import { periodIndex } from './chart-geometry';

export interface Change {
  from: number; // the earlier value
  amount: number;
  // For the bank, by the metric's favourable direction. null: no change, or not judged (share price).
  verdict: 'better' | 'worse' | null;
}

export interface ChangeRow {
  key: string;
  name: string;
  unit: MetricUnit;
  point: MetricPointDto | null; // the value of the newest quarter
  // null when one of the two quarters has no value.
  sincePrevious: Change | null;
  sinceYearBefore: Change | null;
}

export interface QuarterChanges {
  quarter: string; // "2026 Q3"
  previousQuarter: string;
  yearBefore: string;
  rows: ChangeRow[];
}

// Compares the newest quarter with the quarter before and with the same quarter a year earlier.
// Every row is about the same quarter: a metric that the newest report lacks shows as missing,
// not with an older value. null when there is no value at all.
export function quarterChanges(metrics: MetricSeriesDto[]): QuarterChanges | null {
  const found = metrics.flatMap((series) => series.points).filter((point) => point.value !== null);
  if (found.length === 0) {
    return null;
  }
  const newest = Math.max(...found.map((point) => periodIndex(point, 'quarter')));

  return {
    quarter: quarterLabel(newest),
    previousQuarter: quarterLabel(newest - 1),
    yearBefore: quarterLabel(newest - 4),
    rows: metrics.map((series) => {
      const at = (index: number) =>
        series.points.find((point) => periodIndex(point, 'quarter') === index) ?? null;
      const point = at(newest);
      return {
        key: series.key,
        name: series.names.en,
        unit: series.unit,
        point,
        sincePrevious: change(series, at(newest - 1), point),
        sinceYearBefore: change(series, at(newest - 4), point),
      };
    }),
  };
}

function change(
  series: MetricSeriesDto,
  from: MetricPointDto | null,
  to: MetricPointDto | null,
): Change | null {
  if (!from || !to || from.value === null || to.value === null) {
    return null;
  }
  // Values have at most four decimals; rounding removes the error of 24.7 - 22.2 = 2.4999999999999996.
  const amount = Number((to.value - from.value).toFixed(4));
  return { from: from.value, amount, verdict: verdict(series.betterWhen, amount) };
}

function verdict(betterWhen: MetricSeriesDto['betterWhen'], amount: number): Change['verdict'] {
  if (!betterWhen || amount === 0) {
    return null;
  }
  return amount > 0 === (betterWhen === 'higher') ? 'better' : 'worse';
}

// The opposite of periodIndex() for quarters.
function quarterLabel(index: number): string {
  return formatPeriod({ periodYear: Math.floor(index / 4), periodQuarter: (index % 4) + 1 });
}
