import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ConversationsApi } from '../../core/api/conversations';
import { ChatStore } from './chat-store';
import { SourcePanel } from './source-panel';

// The chat layout: conversation list, the open conversation (child route), and the source
// opened from an answer.
@Component({
  selector: 'app-chat-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, RouterLinkActive, RouterOutlet, SourcePanel],
  host: { '[class.source-open]': 'store.source() !== null' },
  templateUrl: './chat-page.html',
  styleUrl: './chat-page.scss',
})
export class ChatPage {
  protected readonly store = inject(ChatStore);
  private readonly api = inject(ConversationsApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly creating = signal(false);
  protected readonly createError = signal<string | null>(null);

  protected newConversation(): void {
    this.creating.set(true);
    this.createError.set(null);
    this.api
      .create()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (conversation) => {
          this.creating.set(false);
          this.store.conversations.reload();
          void this.router.navigate(['/chat', conversation.id]);
        },
        error: () => {
          this.creating.set(false);
          this.createError.set('Could not start a conversation. Try again.');
        },
      });
  }
}
