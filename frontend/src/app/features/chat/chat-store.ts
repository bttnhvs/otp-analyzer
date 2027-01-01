import { Injectable, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { map, tap, type Observable } from 'rxjs';
import { ConversationsApi, type CitationDto } from '../../core/api/conversations';

// State shared by the chat page, its threads and the places that start a chat with a question.
@Injectable({ providedIn: 'root' })
export class ChatStore {
  private readonly api = inject(ConversationsApi);
  private readonly router = inject(Router);

  readonly conversations = rxResource({
    stream: () => this.api.list(),
  });

  // The source open next to the conversation. Set by the thread, shown by the chat page.
  readonly source = signal<CitationDto | null>(null);

  // A question asked on another page, waiting for its new conversation to open.
  // Kept in memory, not in the URL: reloading the page must not ask (and pay for) it again.
  private waiting: { conversationId: string; question: string } | null = null;

  // Creates a conversation and opens it; the chat page then sends the question and shows the answer.
  startWith(question: string): Observable<void> {
    return this.api.create().pipe(
      tap((conversation) => {
        this.handOver(conversation.id, question);
        this.conversations.reload();
        void this.router.navigate(['/chat', conversation.id]);
      }),
      map(() => undefined),
    );
  }

  handOver(conversationId: string, question: string): void {
    this.waiting = { conversationId, question };
  }

  // Returns the question waiting for this conversation, once.
  takeQuestion(conversationId: string): string | null {
    if (this.waiting?.conversationId !== conversationId) {
      return null;
    }
    const { question } = this.waiting;
    this.waiting = null;
    return question;
  }
}
