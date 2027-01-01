import { TestBed } from '@angular/core/testing';
import type { CitationDto } from '../../core/api/conversations';
import { CitationList } from './citation-list';

const quarterly: CitationDto = {
  marker: 1,
  documentId: 'doc-1',
  title: 'Q1 2026 report',
  periodYear: 2026,
  periodQuarter: 1,
  pageNumber: 4,
  snippet: 'Net interest margin was 4.1%',
};

const annual: CitationDto = {
  marker: 3,
  documentId: 'doc-2',
  title: 'Annual report 2025',
  periodYear: 2025,
  periodQuarter: null,
  pageNumber: 12,
  snippet: 'Dividend per share was HUF 371',
};

describe('CitationList', () => {
  function render(citations: CitationDto[], selected: CitationDto | null = null) {
    const fixture = TestBed.createComponent(CitationList);
    fixture.componentRef.setInput('citations', citations);
    fixture.componentRef.setInput('selected', selected);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    return { fixture, buttons: [...element.querySelectorAll('button')] };
  }

  it('lists each source with its marker, title, period and page', () => {
    const { buttons } = render([quarterly, annual]);

    expect(buttons.map((b) => [...b.children].map((part) => part.textContent))).toEqual([
      ['1', 'Q1 2026 report', '2026 Q1 · page 4'],
      ['3', 'Annual report 2025', '2025 · page 12'],
    ]);
  });

  it('opens the selected source and marks the open one', () => {
    const { fixture, buttons } = render([quarterly, annual], quarterly);
    const opened = vi.fn();
    fixture.componentInstance.opened.subscribe(opened);

    buttons[1].click();

    expect(opened).toHaveBeenCalledWith(annual);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });
});
