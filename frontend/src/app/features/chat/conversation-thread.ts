import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { ConversationsApi } from '../../core/api/conversations';
import { ChatStore } from './chat-store';

// One conversation with its messages. Route: /chat/:id
@Component({
  selector: 'app-conversation-thread',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conversation-thread.html',
  styleUrl: './conversation-thread.scss',
})
export class ConversationThread {
  private readonly api = inject(ConversationsApi);
  private readonly store = inject(ChatStore);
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

  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  protected deleteConversation(): void {
    const title = this.conversation.value()?.title ?? 'this conversation';
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) {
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
          this.deleteError.set('Could not delete the conversation. Try again.');
        },
      });
  }
}
