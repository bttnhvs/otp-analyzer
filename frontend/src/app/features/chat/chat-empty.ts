import { ChangeDetectionStrategy, Component } from '@angular/core';
import { t } from '../../core/i18n/language';

// Shown at /chat before a conversation is opened.
@Component({
  selector: 'app-chat-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t('Chat') }}</h1>
    <p class="message">
      {{ t('Open a conversation, or start a new one to ask about your documents.') }}
    </p>
  `,
  styles: `
    .message {
      color: var(--color-muted);
    }
  `,
})
export class ChatEmpty {
  protected readonly t = t;
}
