import type { MetricPointDto, MetricSeriesDto } from '../../core/api/metrics';
import { periodIndex, periodRange } from '../dashboard/chart-geometry';

export interface QuarterSlot {
  label: string; // "2026 Q1"
  point: MetricPointDto | null; // null when there is no report for the quarter
}

// Every quarter from the metric's first to its last, so a missing report leaves a gap in the line.
export function quarterSlots(series: MetricSeriesDto): QuarterSlot[] {
  const byIndex = new Map(series.points.map((point) => [periodIndex(point, 'quarter'), point]));
  return periodRange(series.points, 'quarter').map(({ index, label }) => ({
    label,
    point: byIndex.get(index) ?? null,
  }));
}
