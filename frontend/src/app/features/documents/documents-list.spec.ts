import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { DocumentDto } from '../../core/api/documents';
import { DocumentsList } from './documents-list';

const report: DocumentDto = {
  id: 'doc-1',
  title: 'Q1 2026 report',
  type: 'QUARTERLY_REPORT',
  periodYear: 2026,
  periodQuarter: 1,
  language: 'en',
  fileName: 'report.pdf',
  pageCount: null,
  status: 'FAILED',
  errorMessage: 'no extractable text',
  createdAt: '2026-10-29T12:00:00.000Z',
};

describe('DocumentsList', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DocumentsList],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  async function render(documents: DocumentDto[]) {
    const fixture = TestBed.createComponent(DocumentsList);
    // Not whenStable() yet: it would wait for the request that the test has not answered.
    fixture.detectChanges();
    httpTesting.expectOne('/api/documents').flush(documents);
    await fixture.whenStable();
    return fixture;
  }

  it('shows a row per document with its period and status', async () => {
    const fixture = await render([report]);
    const row: HTMLElement = fixture.nativeElement.querySelector('tbody tr');

    expect(row.textContent).toContain('Q1 2026 report');
    expect(row.textContent).toContain('Quarterly report');
    expect(row.textContent).toContain('2026 Q1');
    const badge = row.querySelector('app-status-badge')!;
    expect(badge.textContent).toContain('Failed');
    expect(badge.getAttribute('title')).toBe('no extractable text');
  });

  it('shows an empty state when there are no documents', async () => {
    const fixture = await render([]);

    expect(fixture.nativeElement.textContent).toContain('No documents yet.');
  });

  it('reloads with the chosen filter', async () => {
    const fixture = await render([report]);

    const typeSelect: HTMLSelectElement = fixture.nativeElement.querySelector('select');
    typeSelect.value = 'ANNUAL_REPORT';
    typeSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const request = httpTesting.expectOne((req) => req.url === '/api/documents');
    expect(request.request.params.get('type')).toBe('ANNUAL_REPORT');
    expect(request.request.params.has('year')).toBe(false);
  });
});
