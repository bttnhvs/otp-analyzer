import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import type { MetricSeriesDto } from '../../core/api/metrics';
import { ChatStore } from '../chat/chat-store';
import { formatChange } from '../home/latest-metric';
import { formatValue } from './chart-geometry';
import { quarterChanges, type ChangeRow } from './quarter-changes';
import { language, t } from '../../core/i18n/language';
import { type Text } from '../../core/i18n/hu';

// The reports rarely explain a ratio itself, only the figure behind it, so "Why?" asks about that too.
const DRIVERS: Partial<Record<string, Text>> = {
  ROE: 'profit after tax',
  EPS: 'profit after tax',
  COST_INCOME: 'operating expenses',
  CET1: 'CET1 capital',
};

// The newest quarter compared with the one before and with a year earlier (SPEC.md 5.4).
// "Better" and "worse" are about the bank's figures, never about the share.
@Component({
  selector: 'app-what-changed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  templateUrl: './what-changed.html',
  styleUrl: './what-changed.scss',
})
export class WhatChanged {
  protected readonly t = t;

  private readonly chatStore = inject(ChatStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly metrics = input.required<MetricSeriesDto[]>(); // quarterly

  protected readonly changes = computed(() => quarterChanges(this.metrics()));

  protected readonly starting = signal(false);
  protected readonly failed = signal(false);

  protected readonly formatValue = formatValue;
  protected readonly formatChange = formatChange;

  // The reports explain the bank's results, not the share price, so there is no "Why?" for that.
  protected canAsk(row: ChangeRow): boolean {
    return row.sincePrevious !== null && row.sincePrevious.verdict !== null;
  }

  protected askWhy(row: ChangeRow): void {
    const question = whyQuestion(row);
    if (!question) {
      return;
    }
    this.starting.set(true);
    this.failed.set(false);
    this.chatStore
      .startWith(question)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          this.starting.set(false);
          this.failed.set(true);
        },
      });
  }
}

// Worded like the reports ("3Q 2026", "q-o-q"): the search compares meanings, and with "2026 Q2 to 2026 Q3"
// it found tables instead of the pages that explain the change. The reports are in English, so a Hungarian
// question carries the English one too; without it those pages were often not found.
function whyQuestion(row: ChangeRow): string | null {
  const { point, sincePrevious } = row;
  if (!sincePrevious || !point || point.value === null) {
    return null;
  }
  const driver = DRIVERS[row.key];
  const from = formatValue(sincePrevious.from, row.unit);
  const to = formatValue(point.value, row.unit);
  const subject = driver ? `${driver}, and with it the ${row.reportName}` : row.reportName;
  const question = `In ${point.periodQuarter}Q ${point.periodYear}, what explains the q-o-q change in the group's ${subject}`;
  if (language() === 'en') {
    return `${question}, from ${from} to ${to}?`;
  }
  const hungarianSubject = driver ? `${t(driver)}, és vele együtt: ${row.name}` : row.name;
  return `Mi magyarázza a csoport következő mutatójának változását az előző negyedévhez képest: ${hungarianSubject}, ${from} → ${to}? (${question}?)`;
}
