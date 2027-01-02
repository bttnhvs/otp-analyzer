import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { outputFromObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { ValuationPointDto } from '../../core/api/metrics';
import { formatPeriod } from '../documents/document-labels';
import { formatValue } from './chart-geometry';
import { RatioChart } from './ratio-chart';
import { t } from '../../core/i18n/language';
import { formatNumber } from '../../core/i18n/format';

// P/B and P/E by quarter, and a calculator for a share price the user types in.
// Shows facts only: it never says whether the share is cheap or worth buying (SPEC.md 3, out of scope).
@Component({
  selector: 'app-valuation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RatioChart, ReactiveFormsModule, RouterLink],
  templateUrl: './valuation.html',
  styleUrl: './valuation.scss',
})
export class Valuation {
  protected readonly t = t;

  readonly points = input.required<ValuationPointDto[]>(); // oldest first

  // Not saved anywhere: it is only used for the calculations on this page.
  protected readonly priceControl = new FormControl<number | null>(null);
  private readonly price = toSignal(this.priceControl.valueChanges, { initialValue: null });

  // The rules on the same page are checked at this price too; an invalid price counts as none.
  readonly priceChange = outputFromObservable(
    this.priceControl.valueChanges.pipe(
      map((price) => (price !== null && price > 0 ? price : null)),
    ),
  );

  protected readonly invalidPrice = computed(() => {
    const price = this.price();
    return price !== null && price <= 0;
  });

  protected readonly hasRatios = computed(() =>
    this.points().some((point) => point.priceToBook !== null || point.priceToEarnings !== null),
  );

  // Two ratios, each with its history and the newest figure the user's price is divided by.
  protected readonly ratios = computed(() => [
    this.ratio(
      t('Price / book value (P/B)'),
      t('Book value per share'),
      (point) => point.priceToBook,
      (point) => point.bookValuePerShare?.value ?? null,
    ),
    this.ratio(
      t('Price / earnings (P/E)'),
      t('Earnings per share, last four quarters'),
      (point) => point.priceToEarnings,
      (point) => point.epsLastFourQuarters,
    ),
  ]);

  protected readonly newestFirst = computed(() => [...this.points()].reverse());

  protected readonly formatPeriod = formatPeriod;
  protected readonly formatNumber = formatNumber;

  protected formatHuf(value: number): string {
    return formatValue(value, 'HUF');
  }

  private ratio(
    name: string,
    divisorName: string,
    ratioOf: (point: ValuationPointDto) => number | null,
    divisorOf: (point: ValuationPointDto) => number | null,
  ) {
    const history = this.points().map((point) => ({
      label: formatPeriod(point),
      value: ratioOf(point),
    }));
    const values = history.map((point) => point.value).filter((value) => value !== null);
    // The newest quarter that has the figure; not always the newest report.
    const newest = this.points()
      .filter((point) => divisorOf(point) !== null)
      .at(-1);
    const divisor = newest ? divisorOf(newest) : null;
    return {
      name,
      history,
      range: values.length === 0 ? null : { min: Math.min(...values), max: Math.max(...values) },
      quarters: values.length,
      divisorName,
      divisor,
      divisorPeriod: newest ? formatPeriod(newest) : null,
      atYourPrice: divide(this.price(), divisor),
    };
  }
}

// The same rule as in backend/src/metrics/valuation.ts: two decimals, and no ratio without a positive divisor.
function divide(price: number | null, perShare: number | null): number | null {
  if (price === null || price <= 0 || perShare === null || perShare <= 0) {
    return null;
  }
  return Math.round((price / perShare) * 100) / 100;
}
