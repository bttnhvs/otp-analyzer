import { Injectable, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ConversationsApi, type CitationDto } from '../../core/api/conversations';

// State shared by the chat page, its threads and the home page's question box.
@Injectable({ providedIn: 'root' })
export class ChatStore {
  private readonly api = inject(ConversationsApi);

  readonly conversations = rxResource({
    stream: () => this.api.list(),
  });

  // The source open next to the conversation. Set by the thread, shown by the chat page.
  readonly source = signal<CitationDto | null>(null);

  // A question typed on the home page, waiting for its new conversation to open.
  // Kept in memory, not in the URL: reloading the page must not ask (and pay for) it again.
  private waiting: { conversationId: string; question: string } | null = null;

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
