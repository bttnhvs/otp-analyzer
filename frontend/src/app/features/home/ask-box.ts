import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ChatStore } from '../chat/chat-store';
import { MAX_QUESTION_LENGTH } from '../chat/question-limit';
import { t } from '../../core/i18n/language';

// Starts a conversation with a question typed on the home page. The chat page shows the answer.
@Component({
  selector: 'app-ask-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="ask()">
      <label class="visually-hidden" for="home-question">{{ t('Your question') }}</label>
      <input
        id="home-question"
        type="text"
        autocomplete="off"
        [placeholder]="t('Ask about the reports, in English or Hungarian')"
        formControlName="question"
        [attr.maxlength]="maxLength"
      />
      <button type="submit" class="primary" [disabled]="starting() || form.invalid">
        {{ starting() ? t('Starting…') : t('Ask') }}
      </button>
    </form>
    @if (failed()) {
      <p role="alert">{{ t('Could not start a conversation. Try again.') }}</p>
    }
  `,
  styles: `
    form {
      display: flex;
      gap: 0.5rem;
      padding: 0.375rem;
      border: 1px solid var(--color-control-border);
      border-radius: var(--radius);
      background: var(--color-surface);

      &:focus-within {
        border-color: var(--color-accent);
      }
    }

    input {
      flex: 1;
      min-width: 0;
      padding: 0.5rem 0.75rem;
      border: none;
      background: none;
      text-overflow: ellipsis;
    }

    p {
      margin: 0.5rem 0 0;
      color: var(--color-danger);
    }
  `,
})
export class AskBox {
  protected readonly t = t;

  private readonly chatStore = inject(ChatStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly form = inject(NonNullableFormBuilder).group({
    // \S: a question of only spaces is not a question.
    question: [
      '',
      [Validators.required, Validators.pattern(/\S/), Validators.maxLength(MAX_QUESTION_LENGTH)],
    ],
  });
  protected readonly maxLength = MAX_QUESTION_LENGTH;
  protected readonly starting = signal(false);
  protected readonly failed = signal(false);

  protected ask(): void {
    if (this.form.invalid || this.starting()) {
      return;
    }
    const question = this.form.controls.question.value.trim();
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
