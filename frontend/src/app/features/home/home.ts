import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MetricsApi } from '../../core/api/metrics';
import { formatValue } from '../dashboard/chart-geometry';
import { formatPeriod } from '../documents/document-labels';
import { AskBox } from './ask-box';
import { formatChange, latestMetric } from './latest-metric';
import { quarterSlots } from './quarter-slots';
import { Sparkline } from './sparkline';
import { TrendChart } from './trend-chart';

// The first page after login: a question box, one metric in a large chart and a tile for each metric.
@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskBox, RouterLink, Sparkline, TrendChart],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  private readonly metricsApi = inject(MetricsApi);

  protected readonly metrics = rxResource({ stream: () => this.metricsApi.list('quarter') });

  // The metrics that have a value, each with its newest figure and its whole history.
  protected readonly tiles = computed(() =>
    // hasValue() is false after an error, when reading value() would throw.
    this.metrics.hasValue()
      ? this.metrics.value().flatMap((series) => {
          const latest = latestMetric(series);
          return latest ? [{ ...latest, slots: quarterSlots(series) }] : [];
        })
      : [],
  );

  // The metric in the large chart; selecting a tile changes it.
  protected readonly selectedKey = signal('ROE');
  protected readonly selected = computed(
    () => this.tiles().find((tile) => tile.key === this.selectedKey()) ?? this.tiles().at(0),
  );

  protected readonly formatValue = formatValue;
  protected readonly formatChange = formatChange;
  protected readonly formatPeriod = formatPeriod;
}
