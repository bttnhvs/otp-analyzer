import { ChangeDetectionStrategy, Component } from '@angular/core';

// Shown at /chat before a conversation is opened.
@Component({
  selector: 'app-chat-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Chat</h1>
    <p class="message">Open a conversation, or start a new one to ask about your documents.</p>
  `,
  styles: `
    .message {
      color: var(--color-muted);
    }
  `,
})
export class ChatEmpty {}
