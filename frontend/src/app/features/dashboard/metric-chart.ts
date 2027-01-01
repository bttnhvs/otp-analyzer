import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import type { Granularity, MetricSeriesDto } from '../../core/api/metrics';
import {
  areaPath,
  formatValue,
  linePath,
  niceTicks,
  periodIndex,
  type Period,
} from './chart-geometry';
import { MetricSource } from './metric-source';

// Drawing area in SVG units. The SVG scales to the card's width through its viewBox.
// About the card's real width, so text and marks are shown at about their real size.
const WIDTH = 400;
const HEIGHT = 200;
// right: half of the last period label has to fit next to the plot.
const MARGIN = { top: 12, right: 28, bottom: 28, left: 48 };
// At most this many period labels under the axis, so "2026 Q1" labels do not overlap.
const MAX_X_LABELS = 5;

const tickFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

// A line chart of one metric over the shared time axis of the dashboard.
@Component({
  selector: 'app-metric-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MetricSource],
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

  private readonly linePoints = computed(() =>
    this.positions().map(({ x, y }) => (y === null ? null : { x, y })),
  );
  protected readonly path = computed(() => linePath(this.linePoints()));
  protected readonly area = computed(() => areaPath(this.linePoints(), this.axisY));

  // A selectable mark for every stored value. One that was not found sits on the axis,
  // so it can still be opened and filled in by hand.
  protected readonly dots = computed(() =>
    this.positions().flatMap(({ period, point, x, y }) =>
      point === null
        ? []
        : [
            {
              point,
              periodLabel: period.label,
              x,
              y: y ?? this.axisY,
              missing: point.value === null,
              title:
                point.value === null
                  ? `${period.label}: not found in ${point.documentTitle}`
                  : `${period.label}: ${formatValue(point.value, this.series().unit)}${
                      point.manuallyEdited ? ' (manually edited)' : ''
                    }`,
            },
          ],
    ),
  );

  // The newest value: stated next to the name and highlighted in the chart.
  protected readonly latest = computed(() => {
    const dot = this.dots()
      .filter((d) => !d.missing)
      .at(-1);
    return dot?.point.value == null
      ? null
      : {
          id: dot.point.id,
          periodLabel: dot.periodLabel,
          text: formatValue(dot.point.value, this.series().unit),
        };
  });

  private readonly marks = viewChildren<ElementRef<SVGGElement>>('mark');

  // The mark whose source is shown under the chart. Kept by id, so it stays open
  // when the data reloads after a correction.
  private readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(
    () => this.dots().find((dot) => dot.point.id === this.selectedId()) ?? null,
  );

  // A value was corrected; the dashboard reloads the metrics.
  readonly corrected = output<void>();

  protected toggle(id: string): void {
    this.selectedId.update((current) => (current === id ? null : id));
  }

  // The panel disappears with the focused close button; put the focus back on the mark that opened it.
  protected closeSource(id: string): void {
    this.selectedId.set(null);
    const index = this.dots().findIndex((dot) => dot.point.id === id);
    this.marks()[index]?.nativeElement.focus();
  }

  protected readonly xLabels = computed(() => {
    const every = Math.ceil(this.periods().length / MAX_X_LABELS);
    return this.positions()
      .filter((_, i) => i % every === 0)
      .map(({ period, x }) => ({ ...period, x }));
  });

  // What a screen reader announces instead of the drawing.
  protected readonly summary = computed(() => {
    const found = this.dots().filter((dot) => !dot.missing);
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
