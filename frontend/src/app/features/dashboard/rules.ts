import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { switchMap, timer } from 'rxjs';
import type { MetricSeriesDto, MetricUnit } from '../../core/api/metrics';
import { RulesApi, type RuleCondition, type RuleDto } from '../../core/api/rules';
import { AuthStore } from '../../core/auth/auth-store';
import { formatPeriod } from '../documents/document-labels';
import { formatValue } from './chart-geometry';
import { t, language, translateServerText } from '../../core/i18n/language';
import { type Text } from '../../core/i18n/hu';

// The ratios a rule can watch besides the metrics (backend/src/rules/rule-subjects.ts).
const RATIOS: { key: string; name: Text; unit: MetricUnit | null }[] = [
  { key: 'PRICE_TO_BOOK', name: 'Price / book (P/B)', unit: null },
  { key: 'PRICE_TO_EARNINGS', name: 'Price / earnings (P/E)', unit: null },
];

// Wait until the user stops typing the price before asking the backend.
const TYPING_PAUSE_MS = 300;

// The same limit as in the backend's CreateRuleDto.
const AT_MOST_TWO_DECIMALS = /^-?\d+(\.\d{1,2})?$/;

// The user's own conditions on the figures and whether they are met (SPEC.md 5.5).
// Shows facts only: a met rule is not a signal to buy or sell.
@Component({
  selector: 'app-rules',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './rules.html',
  styleUrl: './rules.scss',
})
export class Rules {
  protected readonly t = t;

  private readonly api = inject(RulesApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly authStore = inject(AuthStore);

  readonly metrics = input.required<MetricSeriesDto[]>(); // the metrics a rule can watch
  readonly price = input<number | null>(null); // typed in the calculator; null = none

  // The metrics are a parameter too: after a correction they are loaded again, and so are the results.
  protected readonly rules = rxResource({
    params: () => ({ price: this.price(), metrics: this.metrics() }),
    stream: ({ params: { price } }) =>
      price === null
        ? this.api.list()
        : timer(TYPING_PAUSE_MS).pipe(switchMap(() => this.api.list(price))),
  });

  // A resource is empty while it loads for a new price; keep the last list, so the page does not jump.
  protected readonly list = linkedSignal<RuleDto[] | undefined, RuleDto[] | undefined>({
    source: () => (this.rules.hasValue() ? this.rules.value() : undefined),
    computation: (loaded, previous) => loaded ?? previous?.value,
  });
  protected readonly metCount = computed(() => this.list()?.filter((rule) => rule.met).length ?? 0);

  protected readonly subjects = computed(() => [
    ...RATIOS.map((ratio) => ({ ...ratio, name: t(ratio.name) })),
    ...this.metrics().map(({ key, names, unit }) => ({ key, name: names[language()], unit })),
  ]);

  protected readonly form = new FormGroup({
    subject: new FormControl('PRICE_TO_BOOK', { nonNullable: true }),
    condition: new FormControl<RuleCondition>('BELOW', { nonNullable: true }),
    threshold: new FormControl<number | null>(null, [
      Validators.required,
      Validators.pattern(AT_MOST_TWO_DECIMALS),
    ]),
  });
  private readonly subjectKey = toSignal(this.form.controls.subject.valueChanges, {
    initialValue: this.form.controls.subject.value,
  });
  protected readonly thresholdUnit = computed(
    () => this.subjects().find((subject) => subject.key === this.subjectKey())?.unit ?? null,
  );

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly formatPeriod = formatPeriod;
  protected readonly formatValue = formatValue;

  // "Price / book (P/B) below 1.5"
  protected describe(rule: RuleDto): string {
    const params = {
      name: rule.names[language()],
      value: formatValue(rule.threshold, rule.unit),
    };
    return rule.condition === 'BELOW'
      ? t('{name} below {value}', params)
      : t('{name} above {value}', params);
  }

  protected add(): void {
    const { subject, condition, threshold } = this.form.getRawValue();
    if (this.form.invalid || threshold === null) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api
      .create({ subject, condition, threshold })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.form.controls.threshold.reset();
          this.rules.reload();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(errorMessage(err, t('Could not save the rule. Please try again.')));
        },
      });
  }

  protected remove(rule: RuleDto): void {
    this.error.set(null);
    this.api
      .remove(rule.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          // The focused delete button disappears with its rule, so give the focus a place to go.
          this.heading().nativeElement.focus();
          this.rules.reload();
        },
        error: (err: HttpErrorResponse) =>
          this.error.set(errorMessage(err, t('Could not delete the rule. Please try again.'))),
      });
  }
}

// The backend's own message when it is written for the user: bad input, the demo account, too many rules.
function errorMessage(err: HttpErrorResponse, fallback: string): string {
  const message: unknown = err.error?.message;
  if (err.status === 400 && Array.isArray(message)) {
    return message.map(translateServerText).join('. ');
  }
  if ((err.status === 403 || err.status === 409) && typeof message === 'string') {
    return translateServerText(message);
  }
  return fallback;
}
