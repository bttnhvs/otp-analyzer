import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CitationDto } from '../../core/api/conversations';
import { formatPeriod } from '../documents/document-labels';

// The sources under an answer. Each one opens the cited PDF at the cited page.
@Component({
  selector: 'app-citation-list',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Sources</h2>
    <ol>
      @for (citation of citations(); track citation.marker) {
        <li>
          <a
            [routerLink]="['/documents', citation.documentId]"
            [queryParams]="{ page: citation.pageNumber }"
          >
            [{{ citation.marker }}] {{ citation.title }} · {{ formatPeriod(citation) }} · page
            {{ citation.pageNumber }}
          </a>
          @if (citation.snippet) {
            <q>{{ citation.snippet }}</q>
          }
        </li>
      }
    </ol>
  `,
  styles: `
    :host {
      display: block;
      margin-top: 0.75rem;
      padding-top: 0.5rem;
      border-top: 1px solid #d0d7de;
      white-space: normal;
    }

    h2 {
      margin: 0 0 0.25rem;
      font-size: 0.875rem;
    }

    ol {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 0.875rem;
    }

    q {
      display: -webkit-box;
      overflow: hidden;
      color: #555;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2; // the snippet is up to 200 characters; two lines give enough context
    }
  `,
})
export class CitationList {
  readonly citations = input.required<CitationDto[]>();

  protected readonly formatPeriod = formatPeriod;
}
