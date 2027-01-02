import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CountryProfitQuarterDto } from '../../core/api/metrics';
import { formatPeriod } from '../documents/document-labels';
import { formatValue, periodIndex, quarterLabel } from './chart-geometry';
import { RatioChart, type RatioPoint } from './ratio-chart';
import { t, translateServerText } from '../../core/i18n/language';
import { formatPercent, formatSigned } from '../../core/i18n/format';

// Where the group's profit comes from: the newest quarter by country, and one country over time.
@Component({
  selector: 'app-country-profit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RatioChart, RouterLink],
  templateUrl: './country-profit.html',
  styleUrl: './country-profit.scss',
})
export class CountryProfit {
  protected readonly t = t;
  protected readonly translateServerText = translateServerText;

  readonly quarters = input.required<CountryProfitQuarterDto[]>(); // oldest first

  // The newest quarter whose table could be read.
  protected readonly newest = computed(
    () =>
      this.quarters()
        .filter((quarter) => quarter.countries.length > 0)
        .at(-1) ?? null,
  );

  // A newer report without a readable table: say so, or the older figures would look like the newest.
  protected readonly unreadable = computed(() => {
    const last = this.quarters().at(-1);
    return last && last !== this.newest() ? last : null;
  });

  protected readonly rows = computed(() => {
    const newest = this.newest();
    if (!newest) {
      return [];
    }
    const index = periodIndex(newest, 'quarter');
    const largest = Math.max(...newest.countries.map((country) => Math.abs(country.value)));
    return newest.countries
      .map(({ key, name, value }) => {
        const since = (earlier: number) => {
          const before = this.valueAt(key, index - earlier);
          return before === null ? null : value - before;
        };
        return {
          key,
          name,
          value,
          // A share of a loss, or of nothing, has no meaning.
          share: newest.total > 0 ? formatPercent(value / newest.total) : null,
          barWidth: (Math.abs(value) / largest) * 100,
          sincePrevious: since(1),
          sinceYearBefore: since(4),
        };
      })
      .sort((a, b) => Number(a.key === 'OTHER') - Number(b.key === 'OTHER') || b.value - a.value);
  });

  // The country whose history is open under its row.
  protected readonly selected = signal<string | null>(null);

  // Every quarter from the first to the last report; one without a value is a gap in the line.
  protected readonly history = computed<RatioPoint[]>(() => {
    const key = this.selected();
    const first = this.quarters().at(0);
    const last = this.quarters().at(-1);
    if (key === null || !first || !last) {
      return [];
    }
    const start = periodIndex(first, 'quarter');
    return Array.from({ length: periodIndex(last, 'quarter') - start + 1 }, (_, i) => ({
      label: quarterLabel(start + i),
      value: this.valueAt(key, start + i),
    }));
  });

  protected readonly previousQuarter = computed(() => this.labelBefore(1));
  protected readonly yearBefore = computed(() => this.labelBefore(4));

  protected readonly formatPeriod = formatPeriod;

  protected toggle(key: string): void {
    this.selected.update((current) => (current === key ? null : key));
  }

  // Without the unit: the table's header names it once.
  protected formatProfit(value: number): string {
    return formatValue(value, null);
  }

  protected formatDifference(value: number | null): string {
    return value === null ? '–' : formatSigned(value);
  }

  private labelBefore(quarters: number): string {
    const newest = this.newest();
    return newest ? quarterLabel(periodIndex(newest, 'quarter') - quarters) : '';
  }

  private valueAt(key: string, index: number): number | null {
    return (
      this.quarters()
        .find((quarter) => periodIndex(quarter, 'quarter') === index)
        ?.countries.find((country) => country.key === key)?.value ?? null
    );
  }
}
