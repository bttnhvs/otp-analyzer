import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CitationDto } from '../../core/api/conversations';

type Segment = { text: string } | { citation: CitationDto };

// "[2]", and also "[1, 3]". Same pattern as the backend's citations.ts.
const MARKER = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

// Cuts an answer into plain text and source markers. "[1, 3]" becomes two markers.
// A marker with an unknown number stays plain text: there is no source to open.
export function splitAnswer(answer: string, citations: CitationDto[]): Segment[] {
  const segments: Segment[] = [];
  let end = 0;
  for (const match of answer.matchAll(MARKER)) {
    const cited = match[1]
      .split(',')
      .map((number) => citations.find((citation) => citation.marker === Number(number)))
      .filter((citation) => citation !== undefined);
    if (cited.length === 0) {
      continue;
    }
    segments.push({ text: answer.slice(end, match.index) });
    segments.push(...cited.map((citation) => ({ citation })));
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
          [attr.aria-label]="'Open source ' + segment.citation.marker"
          [textContent]="'[' + segment.citation.marker + ']'"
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
  readonly text = input.required<string>();
  readonly citations = input.required<CitationDto[]>();
  readonly opened = output<CitationDto>();

  protected readonly segments = computed(() => splitAnswer(this.text(), this.citations()));
}
