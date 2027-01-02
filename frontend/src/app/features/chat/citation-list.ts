import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { CitationDto } from '../../core/api/conversations';
import { formatPeriod } from '../documents/document-labels';
import { t } from '../../core/i18n/language';

// The sources under an answer. Selecting one opens the cited page next to the conversation.
@Component({
  selector: 'app-citation-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ t('Sources') }}</h2>
    <ol>
      @for (citation of citations(); track citation.marker) {
        <li>
          <button
            type="button"
            [attr.aria-pressed]="citation === selected()"
            (click)="opened.emit(citation)"
          >
            <strong>{{ $index + 1 }}</strong>
            <span class="title">{{ citation.title }}</span>
            <span class="place"
              >{{ formatPeriod(citation) }} ·
              {{ t('page {page}', { page: citation.pageNumber }) }}</span
            >
          </button>
        </li>
      }
    </ol>
  `,
  styles: `
    :host {
      display: block;
      margin-top: 1rem;
    }

    h2 {
      margin: 0 0 0.5rem;
      color: var(--color-muted);
      font-size: 0.875rem;
      font-weight: 600;
    }

    ol {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    button {
      display: flex;
      flex-wrap: wrap;
      gap: 0 0.75rem;
      width: 100%;
      padding: 0.625rem 0.875rem;
      background: var(--color-surface);
      font-size: 0.9375rem;
      text-align: left;

      &[aria-pressed='true'] {
        border-color: var(--color-accent);
        background: var(--color-raised);
      }
    }

    strong {
      color: var(--color-accent);
    }

    .title {
      flex: 1;
      min-width: 0;
    }

    .place {
      color: var(--color-muted);
    }
  `,
})
export class CitationList {
  protected readonly t = t;

  readonly citations = input.required<CitationDto[]>();
  // The source that is open now, if it is one of these.
  readonly selected = input<CitationDto | null>(null);
  readonly opened = output<CitationDto>();

  protected readonly formatPeriod = formatPeriod;
}
