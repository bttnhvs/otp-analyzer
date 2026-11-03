import { Injectable, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ConversationsApi } from '../../core/api/conversations';

// State shared by the chat page and its threads: the conversation list.
@Injectable({ providedIn: 'root' })
export class ChatStore {
  private readonly api = inject(ConversationsApi);

  readonly conversations = rxResource({
    stream: () => this.api.list(),
  });
}
