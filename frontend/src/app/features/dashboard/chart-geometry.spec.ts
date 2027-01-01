import type { MetricPointDto } from '../../core/api/metrics';
import {
  areaPath,
  formatValue,
  linePath,
  niceTicks,
  periodRange,
  periodsWithLabel,
} from './chart-geometry';

function point(periodYear: number, periodQuarter: number | null): MetricPointDto {
  return {
    id: `${periodYear}-${periodQuarter}`,
    periodYear,
    periodQuarter,
    value: 1,
    manuallyEdited: false,
    documentId: 'doc-1',
    documentTitle: 'Report',
    sourcePage: 1,
    sourceSnippet: '1',
  };
}

describe('periodRange', () => {
  it('lists every quarter between the first and the last, across years, missing ones included', () => {
    const labels = periodRange([point(2026, 1), point(2025, 3)], 'quarter').map((p) => p.label);

    expect(labels).toEqual(['2025 Q3', '2025 Q4', '2026 Q1']);
  });

  it('lists every year for annual values', () => {
    const labels = periodRange([point(2025, null), point(2023, null)], 'year').map((p) => p.label);

    expect(labels).toEqual(['2023', '2024', '2025']);
  });

  it('is empty without points', () => {
    expect(periodRange([], 'quarter')).toEqual([]);
  });
});

describe('niceTicks', () => {
  it('picks round steps that cover the values', () => {
    expect(niceTicks(3.9, 4.4)).toEqual([3.8, 4, 4.2, 4.4]);
    // The last tick must reach max, even when max is just above a round step.
    expect(niceTicks(3.9, 4.21)).toEqual([3.9, 4, 4.1, 4.2, 4.3]);
    expect(niceTicks(120, 480)).toEqual([100, 200, 300, 400, 500]);
  });

  it('handles negative values', () => {
    expect(niceTicks(-0.3, 0.5)).toEqual([-0.4, -0.2, 0, 0.2, 0.4, 0.6]);
  });

  it('gives a range around a single value', () => {
    const ticks = niceTicks(18, 18);

    expect(ticks[0]).toBeLessThan(18);
    expect(ticks.at(-1)).toBeGreaterThan(18);
  });
});

describe('linePath', () => {
  it('lifts the pen at a missing value instead of drawing to zero', () => {
    expect(linePath([{ x: 0, y: 10 }, { x: 1, y: 20 }, null, { x: 3, y: 5 }])).toBe(
      'M0,10 L1,20 M3,5',
    );
  });

  it('is empty without values', () => {
    expect(linePath([null, null])).toBe('');
  });
});

describe('areaPath', () => {
  it('closes each stretch down to the axis, so a gap stays empty', () => {
    const points = [{ x: 0, y: 5 }, { x: 10, y: 3 }, null, { x: 30, y: 4 }];
    expect(areaPath(points, 20)).toBe('M0,20 L0,5 L10,3 L10,20 Z M30,20 L30,4 L30,20 Z');
  });
});

describe('formatValue', () => {
  it('writes the unit the way the reports do', () => {
    expect(formatValue(18.25, '%')).toBe('18.25%');
    expect(formatValue(1267.934, 'HUF bn')).toBe('1,267.93 HUF bn');
    expect(formatValue(35420, 'HUF')).toBe('35,420 HUF');
  });
});

describe('periodsWithLabel', () => {
  const periods = [1, 2, 3, 4, 5, 6, 7];

  it('labels every period when there is room', () => {
    expect(periodsWithLabel(periods, 800)).toEqual(periods);
  });

  it('skips periods in a narrow chart, but never the newest', () => {
    expect(periodsWithLabel(periods, 240)).toEqual([1, 4, 7]);
    expect(periodsWithLabel(periods, 10)).toEqual([7]);
  });
});
