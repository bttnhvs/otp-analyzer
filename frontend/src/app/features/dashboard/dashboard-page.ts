import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MetricsApi, type Granularity } from '../../core/api/metrics';
import { periodRange } from './chart-geometry';
import { CountryProfit } from './country-profit';
import { MetricChart } from './metric-chart';
import { Rules } from './rules';
import { Valuation } from './valuation';
import { WhatChanged } from './what-changed';
import { t } from '../../core/i18n/language';
import { type Text } from '../../core/i18n/hu';

@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CountryProfit, MetricChart, RouterLink, Rules, Valuation, WhatChanged],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage {
  protected readonly t = t;

  private readonly api = inject(MetricsApi);

  protected readonly granularity = signal<Granularity>('quarter');
  protected readonly granularityOptions: { value: Granularity; label: Text }[] = [
    { value: 'quarter', label: 'Quarterly' },
    { value: 'year', label: 'Annual' },
  ];

  // Reloads by itself when the switch changes.
  protected readonly metrics = rxResource({
    params: () => this.granularity(),
    stream: ({ params }) => this.api.list(params),
  });

  protected readonly valuation = rxResource({ stream: () => this.api.valuation() });

  protected readonly countries = rxResource({ stream: () => this.api.countries() });

  // The share price typed in the calculator. Cleared with the switch, because the calculator starts empty again.
  protected readonly price = linkedSignal<Granularity, number | null>({
    source: this.granularity,
    computation: () => null,
  });

  // A corrected value can also change the ratios calculated from it.
  protected reload(): void {
    this.metrics.reload();
    this.valuation.reload();
  }

  // One time axis for all charts, from the earliest to the latest period of any metric,
  // so the charts line up under each other.
  protected readonly periods = computed(() =>
    periodRange(this.metrics.value()?.flatMap((s) => s.points) ?? [], this.granularity()),
  );

  protected readonly hasAnyPoint = computed(() =>
    (this.metrics.value() ?? []).some((s) => s.points.length > 0),
  );
}
