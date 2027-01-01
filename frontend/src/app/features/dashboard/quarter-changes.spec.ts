import type { MetricPointDto, MetricSeriesDto } from '../../core/api/metrics';
import { quarterChanges } from './quarter-changes';

// { '2026Q1': 12.8 } → a quarterly series.
function series(
  betterWhen: MetricSeriesDto['betterWhen'],
  values: Record<string, number | null>,
): MetricSeriesDto {
  return {
    key: 'KEY',
    names: { hu: 'KEY', en: 'KEY' },
    unit: '%',
    betterWhen,
    points: Object.entries(values).map(([period, value]) => {
      const [periodYear, periodQuarter] = period.split('Q').map(Number);
      return { periodYear, periodQuarter, value } as MetricPointDto;
    }),
  };
}

describe('quarterChanges', () => {
  it('compares with the quarter before and a year earlier, also across a year end', () => {
    const changes = quarterChanges([
      series('higher', { '2025Q1': 14.9, '2025Q4': 21.3, '2026Q1': 12.8 }),
    ])!;

    expect(changes).toMatchObject({
      quarter: '2026 Q1',
      previousQuarter: '2025 Q4',
      yearBefore: '2025 Q1',
    });
    expect(changes.rows[0].sincePrevious).toEqual({ from: 21.3, amount: -8.5, verdict: 'worse' });
    expect(changes.rows[0].sinceYearBefore).toEqual({ from: 14.9, amount: -2.1, verdict: 'worse' });
  });

  it('judges by the favourable direction of the metric, and not at all without one', () => {
    const fall = { '2026Q2': 41.6, '2026Q3': 40.6 };
    const verdicts = quarterChanges([
      series('higher', fall),
      series('lower', fall),
      series(null, fall),
      series('lower', { '2026Q2': 3.1, '2026Q3': 3.1 }),
    ])!.rows.map((row) => row.sincePrevious!.verdict);

    expect(verdicts).toEqual(['worse', 'better', null, null]);
  });

  it('shows a metric without a value in the newest quarter as missing', () => {
    const { rows } = quarterChanges([
      series('higher', { '2026Q2': 1, '2026Q3': 2 }),
      series('higher', { '2026Q2': 1, '2026Q3': null }),
      series('higher', { '2026Q2': 1 }),
    ])!;

    expect(rows[1].sincePrevious).toBeNull();
    expect(rows[2]).toMatchObject({ point: null, sincePrevious: null, sinceYearBefore: null });
  });

  it('is null without any value', () => {
    expect(quarterChanges([series('higher', { '2026Q3': null })])).toBeNull();
  });
});
