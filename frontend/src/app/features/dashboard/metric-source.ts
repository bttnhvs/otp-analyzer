import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MetricsApi, type MetricPointDto, type MetricUnit } from '../../core/api/metrics';
import { AuthStore } from '../../core/auth/auth-store';
import { formatValue } from './chart-geometry';
import { t, translateServerText } from '../../core/i18n/language';

// The source of one chart point (SPEC.md 5.4): document, page, the original text, and a form to correct the value.
@Component({
  selector: 'app-metric-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './metric-source.html',
  styleUrl: './metric-source.scss',
})
export class MetricSource {
  protected readonly t = t;

  private readonly api = inject(MetricsApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly authStore = inject(AuthStore);

  readonly point = input.required<MetricPointDto>();
  readonly periodLabel = input.required<string>();
  readonly unit = input.required<MetricUnit>();

  readonly saved = output<MetricPointDto>();
  readonly closed = output<void>();

  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  // A group, not a lone control: [formGroup] on the <form> is what makes (ngSubmit) work.
  protected readonly form = new FormGroup({
    value: new FormControl<number | null>(null, [Validators.required]),
  });

  private readonly injector = inject(Injector);
  private readonly valueInput = viewChild<ElementRef<HTMLInputElement>>('valueInput');
  private readonly editButton = viewChild<ElementRef<HTMLButtonElement>>('editButton');

  // By id: the same point reloaded after a save is a new object, but not a new selection.
  private readonly pointId = computed(() => this.point().id);

  constructor() {
    // Another point was selected while the form was open: start over with that point.
    effect(() => {
      this.pointId();
      untracked(() => this.cancel());
    });
    // The form replaces the button that had the focus, so move the focus into the form when it appears.
    effect(() => this.valueInput()?.nativeElement.focus());
  }

  protected formatValue(value: number): string {
    return formatValue(value, this.unit());
  }

  protected edit(): void {
    this.form.setValue({ value: this.point().value });
    this.editing.set(true);
  }

  protected cancel(): void {
    this.editing.set(false);
    this.error.set(null);
  }

  // The form is gone and the button is back only after the next render.
  protected focusEditButton(): void {
    afterNextRender(() => this.editButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected save(): void {
    const { value } = this.form.getRawValue();
    if (this.form.invalid || value === null) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api
      .update(this.point().id, value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.editing.set(false);
          this.focusEditButton();
          this.saved.emit(updated);
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.error.set(errorMessage(err));
        },
      });
  }
}

function errorMessage(err: HttpErrorResponse): string {
  // A 400 carries the validation message, e.g. too many decimals.
  const message: unknown = err.error?.message;
  if (err.status === 400 && Array.isArray(message)) {
    return message.map(translateServerText).join('. ');
  }
  // 403: the demo account; its message is written for the user.
  if (err.status === 403 && typeof message === 'string') {
    return translateServerText(message);
  }
  if (err.status === 404) {
    return t('This value no longer exists. Reload the page.');
  }
  return t('Could not save the value. Please try again.');
}
