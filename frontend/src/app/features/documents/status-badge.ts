import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DocumentStatus } from '../../core/api/documents';
import { DOCUMENT_STATUS_LABELS } from './document-labels';
import { t, translateServerText } from '../../core/i18n/language';

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ label() }}`,
  host: {
    '[class]': "'badge badge--' + status().toLowerCase()",
    '[attr.title]': 'title()',
  },
  styles: `
    :host {
      display: inline-block;
      padding: 0.125rem 0.5rem;
      border-radius: 1rem;
      font-size: 0.75rem;
      font-weight: 600;
      white-space: nowrap;
    }
    :host(.badge--uploaded) {
      background: var(--color-raised);
      color: var(--color-text);
    }
    :host(.badge--processing) {
      background: #453a1f;
      color: #ffdf8f;
    }
    :host(.badge--ready) {
      background: #1f4033;
      color: #9fe3bf;
    }
    :host(.badge--failed) {
      background: #4d2a2c;
      color: #ffb4ae;
    }
  `,
})
export class StatusBadge {
  readonly status = input.required<DocumentStatus>();
  // Why processing failed; shown as a tooltip.
  readonly reason = input<string | null>(null);

  protected readonly title = computed(() => {
    const reason = this.reason();
    return reason === null ? null : translateServerText(reason);
  });
  protected readonly label = computed(() => t(DOCUMENT_STATUS_LABELS[this.status()]));
}
