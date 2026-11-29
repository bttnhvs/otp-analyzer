import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../core/auth/auth-store';
import type { DocumentDto } from '../../core/api/documents';
import { DocumentsList, POLL_INTERVAL_MS } from './documents-list';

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

  describe('status polling', () => {
    const processing: DocumentDto = { ...report, status: 'PROCESSING', errorMessage: null };
    const ready: DocumentDto = { ...report, status: 'READY', errorMessage: null, pageCount: 12 };

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    // whenStable() would hang with fake timers, so the test lets the resource settle by hand:
    // its value arrives in a microtask, then tick() runs change detection and effects.
    async function settle() {
      await vi.advanceTimersByTimeAsync(0);
      TestBed.tick();
    }

    async function renderWithFakeTimers(documents: DocumentDto[]) {
      const fixture = TestBed.createComponent(DocumentsList);
      TestBed.tick();
      httpTesting.expectOne('/api/documents').flush(documents);
      await settle();
      return fixture;
    }

    async function waitForNextPoll() {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
      TestBed.tick();
    }

    it('reloads the list while a document is processing, and stops once it is done', async () => {
      const fixture = await renderWithFakeTimers([processing]);
      httpTesting.expectNone('/api/documents');

      await waitForNextPoll();
      httpTesting.expectOne('/api/documents').flush([ready]);
      await settle();

      const badge: HTMLElement = fixture.nativeElement.querySelector('app-status-badge');
      expect(badge.textContent).toContain('Ready');

      await waitForNextPoll();
      httpTesting.expectNone('/api/documents');
    });

    it('does not poll when every document is finished', async () => {
      await renderWithFakeTimers([ready, report]);

      await waitForNextPoll();
      httpTesting.expectNone('/api/documents');
    });

    it('stops polling when the page is left', async () => {
      const fixture = await renderWithFakeTimers([processing]);

      fixture.destroy();
      await waitForNextPoll();
      httpTesting.expectNone('/api/documents');
    });
  });

  it('hides the upload button for the demo account', async () => {
    TestBed.inject(AuthStore).setSession({
      accessToken: 'token',
      user: { id: 'demo', email: 'demo@example.com', isDemo: true },
    });
    const fixture = await render([report]);

    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    expect(buttons.some((b) => b.textContent!.includes('Upload document'))).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'Uploading is not available in the demo account.',
    );
    TestBed.inject(AuthStore).logout(); // the session is kept in localStorage
  });
});
