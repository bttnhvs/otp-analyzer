import type { MetricPointDto, MetricSeriesDto, MetricUnit } from '../../core/api/metrics';
import { formatSigned } from '../../core/i18n/format';
import { language, t } from '../../core/i18n/language';

export interface LatestMetric {
  key: string;
  name: string;
  unit: MetricUnit;
  point: MetricPointDto & { value: number };
  // Difference from the quarter right before; null when that quarter has no value.
  change: number | null;
}

// The newest value of a metric and how it changed since the previous quarter.
export function latestMetric(series: MetricSeriesDto): LatestMetric | null {
  // Points are ordered from the oldest to the newest.
  const point = series.points.filter((p) => p.value !== null).at(-1);
  if (!point || point.value === null) {
    return null;
  }
  const previous = series.points.find((p) => quarterIndex(p) === quarterIndex(point) - 1);
  return {
    key: series.key,
    name: series.names[language()],
    unit: series.unit,
    point: { ...point, value: point.value },
    change: previous && previous.value !== null ? point.value - previous.value : null,
  };
}

// Consecutive quarters get consecutive numbers, also across a year end.
function quarterIndex(point: MetricPointDto): number {
  return point.periodYear * 4 + (point.periodQuarter ?? 0);
}

// "+1.2 pp" or "-12.5 HUF bn". The difference of two percentages is in percentage points, not in percent.
export function formatChange(change: number, unit: MetricUnit): string {
  return `${formatSigned(change)} ${unit === '%' ? t('pp') : t(unit)}`;
}
