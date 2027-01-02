import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import { ChatStreamApi, ChatStreamError } from '../../core/api/chat-stream';
import { ConversationsApi, type CitationDto, type MessageDto } from '../../core/api/conversations';
import { AnswerText, withoutMarkers } from './answer-text';
import { ChatStore } from './chat-store';
import { CitationList } from './citation-list';
import { MAX_QUESTION_LENGTH } from './question-limit';
import { t, translateServerText, language, type Language } from '../../core/i18n/language';

// They work with any library of reports, and show that both languages are understood.
export const EXAMPLE_QUESTIONS: Record<Language, string[]> = {
  en: [
    'How has the return on equity changed quarter by quarter?',
    'Which subsidiaries earned the most in the latest quarter?',
    'Hogyan változott a nettó kamatmarzs negyedévről negyedévre?',
  ],
  hu: [
    'Hogyan változott a nettó kamatmarzs negyedévről negyedévre?',
    'Melyik leányvállalatok termelték a legtöbb nyereséget a legutóbbi negyedévben?',
    'How has the return on equity changed quarter by quarter?',
  ],
};

// The question being answered and what has arrived of the answer so far.
interface PendingAnswer {
  question: string;
  answer: string;
  citations: CitationDto[];
}

// One conversation with its messages and a box to ask the next question. Route: /chat/:id
@Component({
  selector: 'app-conversation-thread',
  imports: [ReactiveFormsModule, AnswerText, CitationList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conversation-thread.html',
  styleUrl: './conversation-thread.scss',
})
export class ConversationThread {
  protected readonly t = t;
  protected readonly translateServerText = translateServerText;

  private readonly api = inject(ConversationsApi);
  private readonly chatStream = inject(ChatStreamApi);
  protected readonly store = inject(ChatStore);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  // Bound from the route by withComponentInputBinding().
  readonly id = input.required<string>();

  protected readonly conversation = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.api.get(params),
  });

  protected readonly notFound = computed(() => {
    const error = this.conversation.error();
    return error instanceof HttpErrorResponse && error.status === 404;
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    question: ['', [Validators.required, Validators.maxLength(MAX_QUESTION_LENGTH)]],
  });
  protected readonly withoutMarkers = withoutMarkers;
  protected readonly exampleQuestions = computed(() => EXAMPLE_QUESTIONS[language()]);
  protected readonly maxLength = MAX_QUESTION_LENGTH;
  protected readonly pending = signal<PendingAnswer | null>(null);
  // The failed question is kept with the error, so "Try again" can send it again.
  protected readonly sendError = signal<{ message: string; question: string } | null>(null);
  private answerSubscription?: Subscription;

  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  constructor() {
    // Opening another conversation, or leaving the page, closes the source and stops the answer
    // in progress.
    // The backend then aborts the model call and saves nothing.
    effect((onCleanup) => {
      this.id();
      onCleanup(() => {
        this.stopAnswer();
        this.sendError.set(null);
        this.store.source.set(null);
      });
    });

    // A question typed on the home page is sent as soon as its new conversation has loaded.
    effect(() => {
      if (!this.conversation.hasValue()) {
        return;
      }
      const { id } = this.conversation.value();
      // untracked: sending reads and writes other signals, which must not run this effect again.
      untracked(() => {
        const question = this.store.takeQuestion(id);
        if (question) {
          this.ask(question);
        }
      });
    });
  }

  protected send(): void {
    const question = this.form.controls.question.value.trim();
    if (!question || this.form.invalid || this.pending()) {
      return;
    }
    const isFirstQuestion = this.conversation.value()?.messages.length === 0;
    this.form.reset();
    this.sendError.set(null);
    this.pending.set({ question, answer: '', citations: [] });

    this.answerSubscription = this.chatStream.send(this.id(), question).subscribe({
      next: (event) => {
        switch (event.type) {
          case 'token':
            this.pending.update((p) => p && { ...p, answer: p.answer + event.text });
            break;
          case 'citations':
            this.pending.update((p) => p && { ...p, citations: event.citations });
            break;
          case 'done':
            // The backend has saved both messages: show them as part of the thread.
            this.addToThread(this.pending()!, event.messageId);
            if (isFirstQuestion) {
              // The backend named the conversation after it: show the new title here and in the list.
              this.conversation.reload();
              this.store.conversations.reload();
            }
            break;
        }
      },
      error: (error: unknown) => {
        this.pending.set(null);
        // Give the question back, so it can be sent again.
        this.form.setValue({ question });
        this.sendError.set({
          message:
            error instanceof ChatStreamError
              ? translateServerText(error.message)
              : t('The answer could not be generated. Please try again.'),
          question,
        });
      },
      complete: () => this.pending.set(null),
    });
  }

  protected retry(): void {
    const failed = this.sendError();
    if (failed) {
      this.ask(failed.question);
    }
  }

  protected ask(question: string): void {
    this.form.setValue({ question });
    this.send();
  }

  // Enter sends, Shift+Enter starts a new line.
  protected onEnter(event: Event): void {
    if (!(event as KeyboardEvent).shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  // Appends the saved messages locally instead of loading the whole conversation again.
  // The question's id is not sent back; a local one is enough to track it in the list.
  private addToThread({ question, answer, citations }: PendingAnswer, answerId: string): void {
    const now = new Date().toISOString();
    const messages: MessageDto[] = [
      {
        id: `${answerId}-question`,
        role: 'USER',
        content: question,
        citations: null,
        createdAt: now,
      },
      { id: answerId, role: 'ASSISTANT', content: answer, citations, createdAt: now },
    ];
    this.conversation.update(
      (current) => current && { ...current, messages: [...current.messages, ...messages] },
    );
  }

  private stopAnswer(): void {
    this.answerSubscription?.unsubscribe();
    this.answerSubscription = undefined;
    this.pending.set(null);
  }

  protected deleteConversation(): void {
    const title = this.conversation.value()?.title ?? t('this conversation');
    if (!confirm(t('Delete "{title}"? This cannot be undone.', { title }))) {
      return;
    }
    this.deleting.set(true);
    this.deleteError.set(null);
    this.api
      .remove(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.store.conversations.reload();
          void this.router.navigate(['/chat']);
        },
        error: () => {
          this.deleting.set(false);
          this.deleteError.set(t('Could not delete the conversation. Try again.'));
        },
      });
  }
}
