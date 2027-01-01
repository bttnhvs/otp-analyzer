import type { MetricPointDto, MetricSeriesDto } from '../../core/api/metrics';
import { formatChange, latestMetric } from './latest-metric';

function series(...points: [year: number, quarter: number, value: number | null][]) {
  return {
    key: 'ROE',
    names: { hu: 'ROE', en: 'Return on equity' },
    unit: '%',
    betterWhen: 'higher',
    points: points.map(([periodYear, periodQuarter, value]) => ({
      periodYear,
      periodQuarter,
      value,
    })) as MetricPointDto[],
  } satisfies MetricSeriesDto;
}

describe('latestMetric', () => {
  it('compares the newest value with the quarter before, also across a year end', () => {
    const latest = latestMetric(series([2025, 3, 24.4], [2025, 4, 21.5], [2026, 1, 13]))!;

    expect(latest.point.periodYear).toBe(2026);
    expect(latest.point.value).toBe(13);
    expect(latest.change).toBeCloseTo(-8.5);
  });

  it('has no change when the quarter before is missing or has no value', () => {
    expect(latestMetric(series([2025, 3, 24.4], [2026, 1, 13]))!.change).toBeNull();
    expect(latestMetric(series([2025, 4, null], [2026, 1, 13]))!.change).toBeNull();
  });

  it('skips a newest period without a value', () => {
    expect(latestMetric(series([2025, 4, 21.5], [2026, 1, null]))!.point.periodYear).toBe(2025);
    expect(latestMetric(series([2026, 1, null]))).toBeNull();
  });
});

describe('formatChange', () => {
  it('shows the sign and the unit', () => {
    expect(formatChange(1.204, '%')).toBe('+1.2 pp');
    expect(formatChange(-12.5, 'HUF bn')).toBe('-12.5 HUF bn');
    expect(formatChange(0, '%')).toBe('0 pp');
  });
});
