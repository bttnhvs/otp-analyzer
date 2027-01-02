import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
} from '@angular/core';
import type { MetricUnit } from '../../core/api/metrics';
import { elementWidth } from '../../shared/element-width';
import {
  areaPath,
  formatValue,
  linePath,
  niceTicks,
  periodsWithLabel,
} from '../dashboard/chart-geometry';
import type { QuarterSlot } from './quarter-slots';
import { formatNumber } from '../../core/i18n/format';
import { t } from '../../core/i18n/language';

const HEIGHT = 300;
const MARGIN = { top: 12, right: 32, bottom: 32, left: 58 };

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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly width = elementWidth(() => this.host, 800);
  protected readonly plotRight = computed(() => this.width() - MARGIN.right);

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

  protected readonly xLabels = computed(() =>
    periodsWithLabel(this.positions(), this.plotRight() - this.plotLeft),
  );

  // What a screen reader announces instead of the drawing.
  protected readonly summary = computed(
    () =>
      `${t('{name} by quarter', { name: this.name() })}. ${this.dots()
        .map((dot) => dot.title)
        .join(', ')}`,
  );

  protected formatTick(tick: number): string {
    return formatNumber(tick);
  }

  // Vertical position of a value: the lowest tick at the axis, the highest at the top.
  protected y(value: number): number {
    const ticks = this.yTicks();
    const share = (value - ticks[0]) / (ticks.at(-1)! - ticks[0]);
    return this.axisY - share * (this.axisY - MARGIN.top);
  }
}
