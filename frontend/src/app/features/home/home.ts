import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MetricsApi } from '../../core/api/metrics';
import { formatValue } from '../dashboard/chart-geometry';
import { formatPeriod } from '../documents/document-labels';
import { formatChange, latestMetric } from './latest-metric';

// The first page after login: the newest figures, and the way to the three parts of the app.
@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  private readonly metricsApi = inject(MetricsApi);

  protected readonly metrics = rxResource({ stream: () => this.metricsApi.list('quarter') });
  protected readonly latest = computed(() =>
    // hasValue() is false after an error, when reading value() would throw.
    this.metrics.hasValue()
      ? this.metrics
          .value()
          .map(latestMetric)
          .filter((metric) => metric !== null)
      : [],
  );

  protected readonly formatValue = formatValue;
  protected readonly formatChange = formatChange;
  protected readonly formatPeriod = formatPeriod;
}
