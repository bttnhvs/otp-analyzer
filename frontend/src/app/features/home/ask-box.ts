import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ConversationsApi } from '../../core/api/conversations';
import { ChatStore } from '../chat/chat-store';
import { MAX_QUESTION_LENGTH } from '../chat/question-limit';

// Starts a conversation with a question typed on the home page. The chat page sends the question
// and shows the answer.
@Component({
  selector: 'app-ask-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="ask()">
      <label class="visually-hidden" for="home-question">Your question</label>
      <input
        id="home-question"
        type="text"
        autocomplete="off"
        placeholder="Ask about the reports, in English or Hungarian"
        formControlName="question"
        [attr.maxlength]="maxLength"
      />
      <button type="submit" class="primary" [disabled]="starting() || form.invalid">
        {{ starting() ? 'Starting…' : 'Ask' }}
      </button>
    </form>
    @if (failed()) {
      <p role="alert">Could not start a conversation. Try again.</p>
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
  private readonly api = inject(ConversationsApi);
  private readonly chatStore = inject(ChatStore);
  private readonly router = inject(Router);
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
    this.api
      .create()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (conversation) => {
          this.chatStore.handOver(conversation.id, question);
          this.chatStore.conversations.reload();
          void this.router.navigate(['/chat', conversation.id]);
        },
        error: () => {
          this.starting.set(false);
          this.failed.set(true);
        },
      });
  }
}
