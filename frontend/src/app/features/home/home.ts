import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MetricsApi } from '../../core/api/metrics';
import { RulesApi } from '../../core/api/rules';
import { formatValue } from '../dashboard/chart-geometry';
import { quarterChanges } from '../dashboard/quarter-changes';
import { formatPeriod } from '../documents/document-labels';
import { AskBox } from './ask-box';
import { formatChange, latestMetric } from './latest-metric';
import { quarterSlots } from './quarter-slots';
import { Sparkline } from './sparkline';
import { TrendChart } from './trend-chart';
import { t } from '../../core/i18n/language';

// The first page after login: a question box, one metric in a large chart and a tile for each metric.
@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskBox, RouterLink, Sparkline, TrendChart],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  protected readonly t = t;

  private readonly metricsApi = inject(MetricsApi);
  private readonly rulesApi = inject(RulesApi);

  protected readonly metrics = rxResource({ stream: () => this.metricsApi.list('quarter') });

  // Only a short count here; an error or an empty list shows nothing (the rules live on the metrics page).
  private readonly rules = rxResource({ stream: () => this.rulesApi.list() });
  protected readonly rulesSummary = computed(() => {
    const rules = this.rules.hasValue() ? this.rules.value() : [];
    return rules.length === 0
      ? null
      : t('{met} of {count} met', {
          met: rules.filter((rule) => rule.met).length,
          count: rules.length,
        });
  });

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

  // How many figures of the newest quarter moved which way. null without an earlier quarter to compare with.
  protected readonly changes = computed(() => {
    const changes = quarterChanges(this.metrics.hasValue() ? this.metrics.value() : []);
    const verdicts = changes?.rows.map((row) => row.sincePrevious?.verdict) ?? [];
    const better = verdicts.filter((verdict) => verdict === 'better').length;
    const worse = verdicts.filter((verdict) => verdict === 'worse').length;
    return changes && better + worse > 0 ? { ...changes, better, worse } : null;
  });

  // The metric in the large chart; selecting a tile changes it.
  protected readonly selectedKey = signal('ROE');
  protected readonly selected = computed(
    () => this.tiles().find((tile) => tile.key === this.selectedKey()) ?? this.tiles().at(0),
  );

  protected readonly formatValue = formatValue;
  protected readonly formatChange = formatChange;
  protected readonly formatPeriod = formatPeriod;
}
