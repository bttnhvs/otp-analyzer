import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Granularity, MetricSeriesDto } from '../../core/api/metrics';
import { formatValue, linePath, niceTicks, periodIndex, type Period } from './chart-geometry';

// Drawing area in SVG units. The SVG scales to the card's width through its viewBox.
const WIDTH = 600;
const HEIGHT = 220;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 56 };
// At most this many period labels under the axis, so "2026 Q1" labels do not overlap.
const MAX_X_LABELS = 6;

const tickFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

// A line chart of one metric over the shared time axis of the dashboard.
@Component({
  selector: 'app-metric-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './metric-chart.html',
  styleUrl: './metric-chart.scss',
})
export class MetricChart {
  readonly series = input.required<MetricSeriesDto>();
  // Every period of the dashboard, the same for all charts, so the charts line up.
  readonly periods = input.required<Period[]>();
  readonly granularity = input.required<Granularity>();

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly plotLeft = MARGIN.left;
  protected readonly plotRight = WIDTH - MARGIN.right;
  protected readonly axisY = HEIGHT - MARGIN.bottom;

  // The value of each period, null where the report had none or there is no report.
  private readonly values = computed(() => {
    const byIndex = new Map(
      this.series().points.map((point) => [periodIndex(point, this.granularity()), point]),
    );
    return this.periods().map((period) => ({ period, point: byIndex.get(period.index) ?? null }));
  });

  protected readonly hasValues = computed(() =>
    this.series().points.some((point) => point.value !== null),
  );

  protected readonly yTicks = computed(() => {
    const numbers = this.series()
      .points.map((point) => point.value)
      .filter((value) => value !== null);
    return numbers.length === 0 ? [] : niceTicks(Math.min(...numbers), Math.max(...numbers));
  });

  // Each period's position and, where there is a value, the point drawn there.
  private readonly positions = computed(() =>
    this.values().map(({ period, point }, i) => ({
      period,
      point,
      x: this.x(i),
      y: point?.value == null ? null : this.y(point.value),
    })),
  );

  protected readonly path = computed(() =>
    linePath(this.positions().map(({ x, y }) => (y === null ? null : { x, y }))),
  );

  protected readonly dots = computed(() =>
    this.positions().flatMap(({ period, point, x, y }) =>
      point === null || point.value === null || y === null
        ? []
        : [
            {
              id: point.id,
              x,
              y,
              edited: point.manuallyEdited,
              title: `${period.label}: ${formatValue(point.value, this.series().unit)}${
                point.manuallyEdited ? ' (manually edited)' : ''
              }`,
            },
          ],
    ),
  );

  protected readonly xLabels = computed(() => {
    const every = Math.ceil(this.periods().length / MAX_X_LABELS);
    return this.positions()
      .filter((_, i) => i % every === 0)
      .map(({ period, x }) => ({ ...period, x }));
  });

  // What a screen reader announces instead of the drawing.
  protected readonly summary = computed(() => {
    const found = this.dots();
    const last = found.at(-1);
    return last === undefined
      ? `${this.series().names.en}: no values`
      : `${this.series().names.en}: ${found.length} values, latest ${last.title}`;
  });

  protected formatTick(tick: number): string {
    return tickFormat.format(tick);
  }

  // Vertical position of a value: the lowest tick at the axis, the highest at the top.
  protected y(value: number): number {
    const ticks = this.yTicks();
    const low = ticks[0];
    const high = ticks.at(-1)!;
    const share = (value - low) / (high - low);
    return this.axisY - share * (this.axisY - MARGIN.top);
  }

  // Horizontal position of the i-th period; a single period sits in the middle.
  private x(i: number): number {
    const count = this.periods().length;
    if (count <= 1) {
      return (this.plotLeft + this.plotRight) / 2;
    }
    return this.plotLeft + (i * (this.plotRight - this.plotLeft)) / (count - 1);
  }
}
