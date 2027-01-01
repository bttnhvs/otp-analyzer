import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { linePath } from '../dashboard/chart-geometry';
import type { QuarterSlot } from './quarter-slots';

const WIDTH = 120;
const HEIGHT = 36;
const PAD = 5; // room for the dot at the edges

// A small trend line without axes. Decoration for a tile that already states the value in text,
// so it is hidden from screen readers.
@Component({
  selector: 'app-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true">
      <path [attr.d]="path()" />
      @if (last(); as dot) {
        <circle [attr.cx]="dot.x" [attr.cy]="dot.y" r="3.5" />
      }
    </svg>
  `,
  styles: `
    svg {
      display: block;
      width: 100%;
      max-width: 11rem; // wide tiles must not blow the line up
      height: auto;
    }

    path {
      fill: none;
      stroke: var(--color-accent);
      stroke-width: 2;
      stroke-linejoin: round;
    }

    circle {
      fill: var(--color-highlight);
    }
  `,
})
export class Sparkline {
  readonly slots = input.required<QuarterSlot[]>();

  private readonly positions = computed(() => {
    const values = this.slots().map((slot) => slot.point?.value ?? null);
    const numbers = values.filter((value) => value !== null);
    const min = Math.min(...numbers);
    const range = Math.max(...numbers) - min;
    const stepX = (WIDTH - 2 * PAD) / Math.max(values.length - 1, 1);
    return values.map((value, i) => {
      if (value === null) {
        return null;
      }
      // A flat line has no range; it is drawn in the middle.
      const share = range === 0 ? 0.5 : (value - min) / range;
      return { x: PAD + i * stepX, y: HEIGHT - PAD - share * (HEIGHT - 2 * PAD) };
    });
  });

  protected readonly path = computed(() => linePath(this.positions()));
  protected readonly last = computed(() =>
    this.positions()
      .filter((p) => p !== null)
      .at(-1),
  );
}
