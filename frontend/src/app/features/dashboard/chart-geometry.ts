import type { Granularity, MetricPointDto, MetricUnit } from '../../core/api/metrics';
import { formatNumber } from '../../core/i18n/format';
import { t } from '../../core/i18n/language';

// One slot on the shared time axis. index counts quarters (or years) from year 0,
// so consecutive periods differ by 1 and a missing quarter leaves a hole.
export interface Period {
  index: number;
  label: string;
}

export function periodIndex(
  point: Pick<MetricPointDto, 'periodYear' | 'periodQuarter'>,
  granularity: Granularity,
): number {
  return granularity === 'quarter'
    ? point.periodYear * 4 + (point.periodQuarter ?? 1) - 1
    : point.periodYear;
}

// The opposite of periodIndex() for quarters: "2026 Q1".
export function quarterLabel(index: number): string {
  return `${Math.floor(index / 4)} Q${(index % 4) + 1}`;
}

// Every period from the earliest to the latest point, including the ones with no data,
// so a missing quarter shows as a gap instead of the neighbours being drawn next to each other.
export function periodRange(points: MetricPointDto[], granularity: Granularity): Period[] {
  if (points.length === 0) {
    return [];
  }
  const indexes = points.map((point) => periodIndex(point, granularity));
  const first = Math.min(...indexes);
  const last = Math.max(...indexes);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const index = first + i;
    const label = granularity === 'quarter' ? quarterLabel(index) : `${index}`;
    return { index, label };
  });
}

// Round tick values that cover the data, e.g. 3.9…4.4 → [3.8, 4, 4.2, 4.4].
// The step is 1, 2 or 5 times a power of ten, the way people label axes by hand.
export function niceTicks(min: number, max: number, targetCount = 4): number[] {
  if (min === max) {
    // A single value (or a flat line) still needs a range to draw in.
    const pad = Math.abs(min) / 10 || 1;
    return niceTicks(min - pad, max + pad, targetCount);
  }
  const rawStep = (max - min) / targetCount;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep)!;
  const first = Math.floor(min / step) * step;
  // Enough steps to reach max; the small tolerance stops 4.4 / 0.2 = 22.000000000000004 adding a step.
  const steps = Math.ceil((max - first) / step - 1e-9);
  // Rounded, so 0.1 + 0.2 shows as 0.3, not 0.30000000000000004.
  return Array.from({ length: steps + 1 }, (_, i) => Number((first + i * step).toFixed(10)));
}

// An SVG path through the points. A null value lifts the pen ("M" starts a new line),
// so a period without a value is a gap in the line, never a drop to zero.
export function linePath(points: ({ x: number; y: number } | null)[]): string {
  let path = '';
  let penDown = false;
  for (const point of points) {
    if (point === null) {
      penDown = false;
      continue;
    }
    path += `${penDown ? 'L' : 'M'}${point.x},${point.y} `;
    penDown = true;
  }
  return path.trim();
}

// The area between the line and the axis. Each stretch of the line is closed separately,
// so a gap in the line is a gap in the area too.
export function areaPath(points: ({ x: number; y: number } | null)[], axisY: number): string {
  let path = '';
  points.forEach((point, i) => {
    if (point === null) {
      return;
    }
    const startsStretch = !points[i - 1];
    const endsStretch = !points[i + 1];
    path += startsStretch
      ? `M${point.x},${axisY} L${point.x},${point.y} `
      : `L${point.x},${point.y} `;
    path += endsStretch ? `L${point.x},${axisY} Z ` : '';
  });
  return path.trim();
}

// Room for one "2026 Q1" label under the axis, in pixels.
const X_LABEL_WIDTH = 76;

// As many of the periods as have room for a label, counted back from the newest one,
// so that one always has a label.
export function periodsWithLabel<T>(periods: T[], plotWidth: number): T[] {
  const fitting = Math.max(Math.floor(plotWidth / X_LABEL_WIDTH), 1);
  const every = Math.ceil(periods.length / fitting);
  return periods.filter((_, i) => (periods.length - 1 - i) % every === 0);
}

// "18.3%", "267.93 HUF bn", or "1.82" for a ratio, which has no unit.
export function formatValue(value: number, unit: MetricUnit | null): string {
  const number = formatNumber(value);
  if (unit === null) {
    return number;
  }
  return unit === '%' ? `${number}%` : `${number} ${t(unit)}`;
}
