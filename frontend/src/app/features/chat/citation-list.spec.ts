import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
  function render(citations: CitationDto[]): HTMLElement {
    TestBed.configureTestingModule({ imports: [CitationList], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(CitationList);
    fixture.componentRef.setInput('citations', citations);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('lists each source with its marker, title, period and page', () => {
    const element = render([quarterly, annual]);

    const links = [...element.querySelectorAll('a')].map((a) =>
      a.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(links).toEqual([
      '[1] Q1 2026 report · 2026 Q1 · page 4',
      '[3] Annual report 2025 · 2025 · page 12',
    ]);
    expect(element.querySelector('q')!.textContent).toBe('Net interest margin was 4.1%');
  });

  it('links to the PDF at the cited page', () => {
    const element = render([quarterly]);

    expect(element.querySelector('a')!.getAttribute('href')).toBe('/documents/doc-1?page=4');
  });
});
