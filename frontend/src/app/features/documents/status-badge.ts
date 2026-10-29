import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DocumentStatus } from '../../core/api/documents';
import { DOCUMENT_STATUS_LABELS } from './document-labels';

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ label() }}`,
  host: {
    '[class]': "'badge badge--' + status().toLowerCase()",
    '[attr.title]': 'reason()',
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
      background: #eaeef2;
      color: #424a53;
    }
    :host(.badge--processing) {
      background: #fff8c5;
      color: #7d4e00;
    }
    :host(.badge--ready) {
      background: #dafbe1;
      color: #116329;
    }
    :host(.badge--failed) {
      background: #ffebe9;
      color: #a40e26;
    }
  `,
})
export class StatusBadge {
  readonly status = input.required<DocumentStatus>();
  // Why processing failed; shown as a tooltip.
  readonly reason = input<string | null>(null);

  protected readonly label = computed(() => DOCUMENT_STATUS_LABELS[this.status()]);
}
