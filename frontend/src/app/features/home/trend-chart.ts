import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import type { MetricUnit } from '../../core/api/metrics';
import { areaPath, formatValue, linePath, niceTicks } from '../dashboard/chart-geometry';
import type { QuarterSlot } from './quarter-slots';

const HEIGHT = 300;
const MARGIN = { top: 12, right: 32, bottom: 32, left: 58 };
// Room for one "2026 Q1" label under the axis.
const X_LABEL_WIDTH = 76;

const tickFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

// The large chart of the home page. Display only: selecting and correcting a point is on the
// Metrics page.
@Component({
  selector: 'app-trend-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trend-chart.html',
  styleUrl: './trend-chart.scss',
})
export class TrendChart {
  readonly name = input.required<string>();
  readonly unit = input.required<MetricUnit>();
  readonly slots = input.required<QuarterSlot[]>();

  protected readonly height = HEIGHT;
  protected readonly plotLeft = MARGIN.left;
  protected readonly axisY = HEIGHT - MARGIN.bottom;

  // The real width in pixels. Drawing in real pixels, instead of scaling a fixed drawing,
  // keeps the labels readable on a phone.
  protected readonly width = signal(800);
  protected readonly plotRight = computed(() => this.width() - MARGIN.right);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    // Only in the browser, once the element exists.
    afterNextRender(() => {
      const observer = new ResizeObserver(([entry]) => this.width.set(entry.contentRect.width));
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected readonly yTicks = computed(() => {
    const numbers = this.slots()
      .map((slot) => slot.point?.value ?? null)
      .filter((value) => value !== null);
    return numbers.length === 0 ? [] : niceTicks(Math.min(...numbers), Math.max(...numbers));
  });

  private readonly positions = computed(() => {
    const slots = this.slots();
    const stepX = (this.plotRight() - this.plotLeft) / Math.max(slots.length - 1, 1);
    return slots.map(({ label, point }, i) => ({
      label,
      value: point?.value ?? null,
      x: this.plotLeft + i * stepX,
    }));
  });

  protected readonly dots = computed(() =>
    this.positions().flatMap(({ label, value, x }) =>
      value === null
        ? []
        : [{ x, y: this.y(value), title: `${label}: ${formatValue(value, this.unit())}` }],
    ),
  );

  private readonly linePoints = computed(() =>
    this.positions().map(({ value, x }) => (value === null ? null : { x, y: this.y(value) })),
  );
  protected readonly line = computed(() => linePath(this.linePoints()));
  protected readonly area = computed(() => areaPath(this.linePoints(), this.axisY));

  // As many labels as fit, counted back from the newest quarter, so that one always has a label.
  protected readonly xLabels = computed(() => {
    const positions = this.positions();
    const fitting = Math.max(Math.floor((this.plotRight() - this.plotLeft) / X_LABEL_WIDTH), 1);
    const every = Math.ceil(positions.length / fitting);
    return positions.filter((_, i) => (positions.length - 1 - i) % every === 0);
  });

  // What a screen reader announces instead of the drawing.
  protected readonly summary = computed(
    () =>
      `${this.name()} by quarter. ${this.dots()
        .map((dot) => dot.title)
        .join(', ')}`,
  );

  protected formatTick(tick: number): string {
    return tickFormat.format(tick);
  }

  // Vertical position of a value: the lowest tick at the axis, the highest at the top.
  protected y(value: number): number {
    const ticks = this.yTicks();
    const share = (value - ticks[0]) / (ticks.at(-1)! - ticks[0]);
    return this.axisY - share * (this.axisY - MARGIN.top);
  }
}
