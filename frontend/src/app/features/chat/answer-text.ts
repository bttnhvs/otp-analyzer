import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CitationDto } from '../../core/api/conversations';
import { t } from '../../core/i18n/language';

// `number` is what the reader sees: the sources of an answer are numbered from 1, in the order of the list
// under it. The marker in the text is the position in the prompt, so an only source could be "[21]".
type Segment = { text: string } | { citation: CitationDto; number: number };

// "[2]", and also "[1, 3]". Same pattern as the backend's citations.ts.
const MARKER = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

// For an answer that is still arriving: its sources are not known yet, so its markers cannot be numbered.
// Also removes a marker that is only half there, e.g. "[2".
export function withoutMarkers(answer: string): string {
  return answer.replace(/\s*\[[\d,\s]*(\]|$)/g, '');
}

// Cuts an answer into plain text and source markers. "[1, 3]" becomes two markers.
// A marker with an unknown number stays plain text: there is no source to open.
export function splitAnswer(answer: string, citations: CitationDto[]): Segment[] {
  const segments: Segment[] = [];
  let end = 0;
  for (const match of answer.matchAll(MARKER)) {
    const cited = match[1]
      .split(',')
      .map((marker) => citations.findIndex((citation) => citation.marker === Number(marker)))
      .filter((index) => index !== -1);
    if (cited.length === 0) {
      continue;
    }
    segments.push({ text: answer.slice(end, match.index) });
    segments.push(...cited.map((index) => ({ citation: citations[index], number: index + 1 })));
    end = match.index + match[0].length;
  }
  segments.push({ text: answer.slice(end) });
  return segments;
}

// An answer whose [n] markers open their source.
@Component({
  selector: 'app-answer-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // textContent, not {{ }}: the text keeps its line breaks (pre-wrap), so the spaces and new lines
  // of this template must not end up in it.
  template: `
    @for (segment of segments(); track $index) {
      @if ('citation' in segment) {
        <button
          type="button"
          [attr.aria-label]="t('Open source {number}', { number: segment.number })"
          [textContent]="'[' + segment.number + ']'"
          (click)="opened.emit(segment.citation)"
        ></button>
      } @else {
        <span [textContent]="segment.text"></span>
      }
    }
  `,
  styles: `
    button {
      padding: 0;
      border: none;
      background: none;
      color: var(--color-accent);
      font-weight: 600;

      &:hover {
        text-decoration: underline;
      }
    }
  `,
})
export class AnswerText {
  protected readonly t = t;

  readonly text = input.required<string>();
  readonly citations = input.required<CitationDto[]>();
  readonly opened = output<CitationDto>();

  protected readonly segments = computed(() => splitAnswer(this.text(), this.citations()));
}
