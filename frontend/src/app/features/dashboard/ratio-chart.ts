import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  viewChild,
} from '@angular/core';
import { elementWidth } from '../../shared/element-width';
import { linePath, niceTicks, periodsWithLabel } from './chart-geometry';
import { t } from '../../core/i18n/language';
import { formatNumber } from '../../core/i18n/format';

export interface RatioPoint {
  label: string; // "2026 Q1"
  value: number | null;
}

// The same drawing area as MetricChart, so the charts of the page look alike.
const HEIGHT = 220;
const MARGIN = { top: 12, right: 28, bottom: 28, left: 54 };

// A calculated ratio by quarter, and optionally the ratio at the user's own share price as a dashed line.
// Its points cannot be selected or corrected like in MetricChart: they are calculated, not extracted.
@Component({
  selector: 'app-ratio-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ratio-chart.html',
  styleUrl: './ratio-chart.scss',
})
export class RatioChart {
  protected readonly t = t;

  readonly name = input.required<string>();
  readonly points = input.required<RatioPoint[]>();
  readonly atYourPrice = input<number | null>(null);

  private readonly figure = viewChild.required<ElementRef<HTMLElement>>('figure');
  protected readonly width = elementWidth(() => this.figure().nativeElement, 400);
  protected readonly height = HEIGHT;
  protected readonly plotLeft = MARGIN.left;
  protected readonly plotRight = computed(() => this.width() - MARGIN.right);
  protected readonly axisY = HEIGHT - MARGIN.bottom;

  protected readonly ticks = computed(() => {
    // The user's ratio counts too, so its line is always inside the chart.
    const values = [...this.points().map((point) => point.value), this.atYourPrice()].filter(
      (value) => value !== null,
    );
    return values.length === 0 ? [] : niceTicks(Math.min(...values), Math.max(...values));
  });

  private readonly positions = computed(() =>
    this.points().map(({ label, value }, i) => ({
      label,
      value,
      x: this.x(i),
      y: value === null ? null : this.y(value),
    })),
  );

  protected readonly path = computed(() =>
    linePath(this.positions().map(({ x, y }) => (y === null ? null : { x, y }))),
  );

  protected readonly dots = computed(() =>
    this.positions().flatMap(({ label, value, x, y }) =>
      value === null || y === null ? [] : [{ x, y, title: `${label}: ${this.format(value)}` }],
    ),
  );

  protected readonly xLabels = computed(() =>
    periodsWithLabel(this.positions(), this.plotRight() - this.plotLeft),
  );

  // What a screen reader announces instead of the drawing.
  protected readonly summary = computed(() =>
    [t('{name} by quarter', { name: this.name() }), ...this.dots().map((dot) => dot.title)].join(
      ', ',
    ),
  );

  protected format(value: number): string {
    return formatNumber(value);
  }

  protected y(value: number): number {
    const low = this.ticks()[0];
    const high = this.ticks().at(-1)!;
    return this.axisY - ((value - low) / (high - low)) * (this.axisY - MARGIN.top);
  }

  // A single quarter sits in the middle.
  private x(i: number): number {
    const count = this.points().length;
    return count <= 1
      ? (this.plotLeft + this.plotRight()) / 2
      : this.plotLeft + (i * (this.plotRight() - this.plotLeft)) / (count - 1);
  }
}
